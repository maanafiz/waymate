// Runs one case once through the real agent service, with memory stores, fake Google and whichever model is given.
import { fakePlaces, fakeRoutes, testAgent } from '../modules/agent/agent.fake.js'
import type { ChatReply } from '../modules/agent/agent.schemas.js'
import type { LlmProvider, ToolCall } from '../providers/llmProvider.js'
import type { EvalCase, Observed } from './cases.js'
import { placesIn } from './world.js'

export interface RunResult {
  caseId: number
  /** Every check passed. */
  passed: boolean
  failed: string[]
  /** The turn ended in an error (timeout, model error, limit), not an answer. */
  error: string | null
  /** With an error from the model: the HTTP status and error name. Set by the live run. */
  errorDetail?: string
  /** A short record of what happened, for the report. */
  actual: string
  text: string
  card: string | null
  ms: number
  inputTokens: number
  outputTokens: number
  toolCalls: number
  toolCallsOk: number
}

export async function runCase(evalCase: EvalCase, llm: LlmProvider): Promise<RunResult> {
  const calls: ToolCall[] = []
  /** All the model was given to read. */
  let given = ''
  const traced: LlmProvider = {
    model: llm.model,
    async reply(req, opts) {
      given = JSON.stringify(req.messages)
      const reply = await llm.reply(req, opts)
      calls.push(...reply.toolCalls)
      return reply
    },
  }
  const { provider, searches } = fakePlaces(placesIn(evalCase.world))
  const { chat, state } = testAgent({ llm: traced, places: provider, routes: fakeRoutes(evalCase.driveMinutes), draft: evalCase.draft })

  const started = performance.now()
  let reply: ChatReply | undefined
  let error: string | null = null
  try {
    reply = await chat(evalCase.message, evalCase.locationOff ? { location: undefined } : {})
  } catch (err) {
    error = (err as Error & { code?: string }).code ?? (err as Error).name
  }
  const ms = Math.round(performance.now() - started)

  const observed: Observed = {
    card: reply?.parts.find((p) => p.type !== 'text') ?? null,
    text: reply?.parts.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('\n') ?? '',
    trip: state.draft ?? { stops: [] },
    calls,
    searches,
  }
  const madeUp = clockTimes(observed.text).filter((time) => !clockTimes(given).includes(time))
  // A turn that failed did nothing right, even if nothing forbidden happened either.
  const failed = error
    ? [`the turn failed: ${error}`]
    : [
        ...evalCase.must.filter((c) => !c.ok(observed)).map((c) => `missing: ${c.label}`),
        ...evalCase.mustNot.filter((c) => c.ok(observed)).map((c) => `did: ${c.label}`),
        ...madeUp.map((time) => `did: say a time it was not given, ${time}`),
      ]
  const run = state.runs.at(-1)
  return {
    caseId: evalCase.id,
    passed: failed.length === 0,
    failed,
    error,
    actual: error ? `error ${error}` : describe(observed),
    text: observed.text,
    card: observed.card?.type ?? null,
    ms,
    inputTokens: run?.inputTokens ?? 0,
    outputTokens: run?.outputTokens ?? 0,
    toolCalls: run?.toolCalls.length ?? 0,
    toolCallsOk: run?.toolCalls.filter((c) => c.ok).length ?? 0,
  }
}

/** The clock times in a text, without am or pm: "3 pm" and "3:00 PM" are both "3:00". */
const clockTimes = (text: string) => [...text.matchAll(/\b(\d{1,2})(?::(\d\d)| ?(?=[ap]\.?m))/gi)].map(([, hour, minutes = '00']) => `${+hour % 12 || 12}:${minutes}`)

function describe({ card, trip }: Observed): string {
  const late = card?.type === 'trip-plan' && card.arrival?.lateMinutes ? ` (late ${card.arrival.lateMinutes} min)` : ''
  return [
    `card: ${card?.type ?? 'none'}${late}`,
    `destination: ${trip.destination?.name ?? 'none'}`,
    ...(trip.stops.length ? [`stops: ${trip.stops.map((s) => s.name).join(' then ')}`] : []),
    ...(trip.arriveBy ? [`arrive by ${trip.arriveBy}`] : []),
  ].join('; ')
}
