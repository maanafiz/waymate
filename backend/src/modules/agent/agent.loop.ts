// The model and its tools, round after round, until the model answers or a tool ends the turn.
import { UpstreamError } from '../../core/errors.js'
import type { LlmMessage, LlmProvider, ToolResult } from '../../providers/llmProvider.js'
import { MAX_REPLY, type ChatReply } from './agent.schemas.js'
import type { AgentRun } from './runLog.js'
import type { RunContext, ToolRegistry } from './tools/registry.js'

// Limits on one turn, so a confused model cannot run up time or cost.
export const MAX_ROUNDS = 6
/** How often the model may put a tool's wrong arguments right. */
const MAX_REPAIRS = 2

export type Part = ChatReply['parts'][number]

/** Counted as the loop goes, so they are there for the run log even when it throws. */
interface LoopStats {
  rounds: number
  inputTokens: number
  outputTokens: number
  toolCalls: AgentRun['toolCalls']
  /** Set where the loop gives up, as the error alone does not say why. */
  gaveUp?: 'limit' | 'bad_args'
}

export const newLoopStats = (): LoopStats => ({ rounds: 0, inputTokens: 0, outputTokens: 0, toolCalls: [] })

/**
 * Runs the model and its tools until it answers or a tool ends the turn.
 * Returns everything Mate said across model calls and the card of the tool that ended the turn, if any.
 * The client never gets more text than the saved reply holds.
 */
export async function runToolLoop(
  {
    llm,
    instructions,
    tools,
    messages,
    ctx,
    onText,
  }: {
    llm: LlmProvider
    instructions: string
    tools: ToolRegistry
    /** The conversation so far, ending with the person's message. Tool rounds are added to it. */
    messages: LlmMessage[]
    ctx: RunContext
    onText?: (text: string) => void
  },
  stats: LoopStats,
): Promise<{ text: string; card?: Part }> {
  let text = ''
  let room = MAX_REPLY
  const invalid = new Map<string, number>()
  while (stats.rounds < MAX_ROUNDS) {
    ctx.signal.throwIfAborted()
    stats.rounds++
    let started = false
    const forward = (piece: string) => {
      if (!piece) return
      if (!started && text) piece = `\n\n${piece}`
      started = true
      const part = piece.slice(0, room)
      room -= part.length
      if (part) onText?.(part)
    }
    const reply = await llm.reply({ instructions, messages, tools: tools.definitions }, { signal: ctx.signal, onText: forward })
    stats.inputTokens += reply.inputTokens
    stats.outputTokens += reply.outputTokens
    if (reply.text) text = (text ? `${text}\n\n${reply.text}` : reply.text).slice(0, MAX_REPLY)
    if (!reply.toolCalls.length) return { text }

    messages.push({ role: 'assistant', content: reply.text, toolCalls: reply.toolCalls, providerState: reply.providerState })
    const results: ToolResult[] = []
    // Counted once per model call, so calls made side by side are one attempt.
    const wrong = new Set<string>()
    for (const call of reply.toolCalls) {
      // A name we do not know is the model's own words, so it is not logged.
      const entry: AgentRun['toolCalls'][number] = { name: tools.has(call.name) ? call.name : 'unknown', ok: false, ms: 0 }
      stats.toolCalls.push(entry)
      const calledAt = performance.now()
      let outcome
      try {
        outcome = await tools.run(call, ctx)
        // A failure that may pass is tried once more here, so the model does not have to.
        if ('error' in outcome && outcome.retryable) {
          ctx.signal.throwIfAborted()
          outcome = await tools.run(call, ctx)
        }
        entry.ok = 'output' in outcome || 'end' in outcome
        if ('output' in outcome && outcome.log) Object.assign(entry, outcome.log)
      } finally {
        entry.ms = Math.round(performance.now() - calledAt)
      }
      ctx.signal.throwIfAborted()
      if ('end' in outcome) return { text, card: outcome.end }
      const key = tools.has(call.name) ? call.name : ''
      if ('invalid' in outcome) wrong.add(key)
      else invalid.delete(key)
      results.push({
        callId: call.id,
        name: call.name,
        ...('output' in outcome
          ? { output: outcome.output }
          : { isError: true, output: 'invalid' in outcome ? outcome.invalid : { error: outcome.error } }),
      })
    }
    for (const key of wrong) {
      const attempts = (invalid.get(key) ?? 0) + 1
      if (attempts > MAX_REPAIRS) {
        stats.gaveUp = 'bad_args'
        throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
      }
      invalid.set(key, attempts)
    }
    messages.push({ role: 'tool', results })
    // The model sees these results next round, so the ids in them may be used from then on.
    ctx.places.reveal()
  }
  stats.gaveUp = 'limit'
  throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't finish that. Try asking for less at once.")
}
