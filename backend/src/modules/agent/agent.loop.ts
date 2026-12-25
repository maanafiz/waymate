// The model and its tools, round after round, until it replies.
import { NoRouteError, UpstreamError } from '../../core/errors.js'
import type { LlmMessage, LlmProvider, ToolCall, ToolResult } from '../../providers/llmProvider.js'
import { SYSTEM_PROMPT } from './agent.prompts.js'
import { MAX_REPLY } from './agent.schemas.js'
import { Refused } from './refused.js'
import type { AgentRun } from './runLog.js'
import type { Tool } from './tools/defineTool.js'
import { searchPlaces } from './tools/searchPlaces.js'
import { updateTrip } from './tools/updateTrip.js'
import type { Turn } from './turn.js'

export const MAX_ROUNDS = 6

const TOOLS: Tool[] = [searchPlaces, updateTrip]

/** Returns what Mate says: the first answer without a tool call. `messages` ends with the person's message; the tool rounds are added to it. */
export async function runToolLoop(llm: LlmProvider, messages: LlmMessage[], turn: Turn, run: AgentRun): Promise<string> {
  while (run.rounds < MAX_ROUNDS) {
    turn.signal.throwIfAborted()
    run.rounds++
    const answer = await llm.reply(
      { instructions: SYSTEM_PROMPT, messages, tools: TOOLS.map((t) => t.definition) },
      { signal: turn.signal },
    )
    run.inputTokens += answer.inputTokens
    run.outputTokens += answer.outputTokens
    if (!answer.toolCalls.length) return answer.text.slice(0, MAX_REPLY)

    messages.push({ role: 'assistant', content: answer.text, toolCalls: answer.toolCalls, providerState: answer.providerState })
    const results = new Map<ToolCall, ToolResult>()
    for (const call of [...answer.toolCalls].sort((a, b) => rank(a) - rank(b))) {
      results.set(call, await runCall(call, turn, run))
    }
    // In the order the model asked: Gemini may leave out call ids, and then only the position says which is which.
    messages.push({ role: 'tool', results: answer.toolCalls.map((call) => results.get(call)!) })
    turn.places.markRead()
  }
  run.outcome = 'limit'
  throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't finish that. Try asking for less at once.")
}

/** The order calls run in: stops are searched along the route, so the start and the destination come first. */
function rank({ name, args }: ToolCall): number {
  if (name !== searchPlaces.definition.name) return 2
  return { start: 0, destination: 1, stop: 3 }[(args as { slot?: string })?.slot ?? ''] ?? 2
}

async function runCall(call: ToolCall, turn: Turn, run: AgentRun): Promise<ToolResult> {
  const tool = TOOLS.find((t) => t.definition.name === call.name)
  // A name we do not know is the model's own words, so it is not logged.
  const entry: AgentRun['toolCalls'][number] = { name: tool ? call.name : 'unknown', ok: false, ms: 0 }
  run.toolCalls.push(entry)
  const calledAt = performance.now()
  try {
    if (!tool) throw new Refused('There is no tool with that name')
    const output = await tool.run(call.args, turn)
    entry.ok = true
    return { callId: call.id, name: call.name, output }
  } catch (err) {
    const error = whatToDo(err)
    if (turn.signal.aborted || !error) throw err
    return { callId: call.id, name: call.name, isError: true, output: { error } }
  } finally {
    entry.ms = Math.round(performance.now() - calledAt)
  }
}

/** What the model reads when a call fails. Nothing when the fault is in our own code. */
function whatToDo(err: unknown): string | undefined {
  if (err instanceof Refused) return err.message
  if (err instanceof NoRouteError) return 'No road reaches that place. Ask for another one.'
  if (err instanceof UpstreamError) return 'The map service is not answering. Say so and suggest the Add Trip form.'
}
