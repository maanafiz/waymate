// The model and its tools, round after round, until a tool ends the turn.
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
 * Runs the model and its tools until a tool ends the turn: reply (words and any questions) or show_trip (a card).
 * The model must call a tool every round. Text alone is asked for again once, then the turn fails, so the person
 * never sees words that promise a card the model did not make.
 * Returns what Mate said and the card of the tool that ended the turn, if any.
 */
export async function runToolLoop(
  {
    llm,
    instructions,
    tools,
    messages,
    ctx,
  }: {
    llm: LlmProvider
    instructions: string
    tools: ToolRegistry
    /** The conversation so far, ending with the person's message. Tool rounds are added to it. */
    messages: LlmMessage[]
    ctx: RunContext
  },
  stats: LoopStats,
): Promise<{ text: string; card?: Part }> {
  const invalid = new Map<string, number>()
  let askedAgain = false
  while (stats.rounds < MAX_ROUNDS) {
    ctx.signal.throwIfAborted()
    stats.rounds++
    const reply = await llm.reply({ instructions, messages, tools: tools.definitions, requireTool: true }, { signal: ctx.signal })
    stats.inputTokens += reply.inputTokens
    stats.outputTokens += reply.outputTokens
    if (!reply.toolCalls.length) {
      // Text alone, though a tool call was required: logged, then the same call once more, then give up.
      stats.toolCalls.push({ name: 'text_only', ok: false, ms: 0 })
      if (askedAgain) throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
      askedAgain = true
      continue
    }

    messages.push({ role: 'assistant', content: reply.text, toolCalls: reply.toolCalls, providerState: reply.providerState })
    const results: ToolResult[] = []
    // Counted once per model call, so calls made side by side are one attempt.
    const wrong = new Set<string>()
    // A call that ends the turn runs after the others, so a change made in the same round is never lost.
    const calls = [...reply.toolCalls.filter((c) => !tools.endsTurn(c.name)), ...reply.toolCalls.filter((c) => tools.endsTurn(c.name))]
    for (const call of calls) {
      // An earlier call of this round failed: the model sees why before anything else runs on what it may have changed.
      if (results.some((r) => r.isError)) {
        const error = tools.endsTurn(call.name) ? 'not run: fix the failed call first' : 'not run: an earlier call failed'
        results.push({ callId: call.id, name: call.name, isError: true, output: { error } })
        continue
      }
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
        entry.ok = 'output' in outcome || 'end' in outcome || 'reply' in outcome
        if ('output' in outcome && outcome.log) Object.assign(entry, outcome.log)
      } finally {
        entry.ms = Math.round(performance.now() - calledAt)
      }
      ctx.signal.throwIfAborted()
      // The person sees reply's text, or with show_trip what the model wrote in that same round: words from
      // earlier rounds ("Let me look…") are not shown.
      if ('end' in outcome) return { text: reply.text.trim().slice(0, MAX_REPLY), card: outcome.end }
      if ('reply' in outcome) return { text: outcome.reply.text, ...(outcome.reply.card && { card: outcome.reply.card }) }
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
