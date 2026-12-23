// Runs one case once through the real agent service, with in-memory stores, fake Google and whichever model is given.
import { fakeRoutes, memoryDrafts, memoryRunLog, memoryStore, silent } from '../modules/agent/agent.fake.js'
import { chatRequest, type ChatReply } from '../modules/agent/agent.schemas.js'
import { createAgentService } from '../modules/agent/agent.service.js'
import type { LlmProvider, ToolCall } from '../providers/llmProvider.js'
import type { EvalCase, Observed } from './cases.js'
import { DRIVE_MINUTES, HOME, NOW, worldPlaces } from './world.js'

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
  const traced: LlmProvider = {
    model: llm.model,
    async reply(req, opts) {
      const reply = await llm.reply(req, opts)
      calls.push(...reply.toolCalls)
      return reply
    },
  }
  const drafts = memoryDrafts(evalCase.draft)
  const { runLog, runs } = memoryRunLog()
  const service = createAgentService({
    llm: traced,
    store: memoryStore().store,
    drafts: drafts.drafts,
    log: silent,
    placeProvider: worldPlaces(evalCase.world),
    routeProvider: fakeRoutes(evalCase.driveMinutes ?? DRIVE_MINUTES).provider,
    runLog,
    clock: () => new Date(NOW),
  })
  const request = chatRequest.parse({
    conversationId: crypto.randomUUID(),
    message: evalCase.message,
    now: NOW,
    ...(!evalCase.locationOff && { location: HOME }),
  })

  const started = performance.now()
  let reply: ChatReply | undefined
  let error: string | null = null
  try {
    reply = await service.chat('eval', request)
  } catch (err) {
    error = (err as Error & { code?: string }).code ?? (err as Error).name
  }
  const ms = Math.round(performance.now() - started)

  const observed: Observed = {
    card: (reply?.parts.find((p) => p.type !== 'text') as Observed['card']) ?? null,
    text: reply?.parts.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('\n') ?? '',
    trip: drafts.saved(request.conversationId) ?? evalCase.draft ?? { ...(!evalCase.locationOff && { start: 'here' as const }), stops: [] },
    calls,
  }
  // A turn that failed did nothing right, even if nothing forbidden happened either.
  const failed = error
    ? [`the turn failed: ${error}`]
    : [
        ...evalCase.must.filter((c) => !c.ok(observed)).map((c) => `missing: ${c.label}`),
        ...evalCase.mustNot.filter((c) => c.ok(observed)).map((c) => `did: ${c.label}`),
      ]
  const run = runs.at(-1)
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

function describe({ card, trip }: Observed): string {
  const late = card?.type === 'trip-plan' && card.arrival?.lateMinutes ? ` (late ${card.arrival.lateMinutes} min)` : ''
  return [
    `card: ${card?.type ?? 'none'}${late}`,
    `destination: ${trip.destination?.name ?? 'none'}`,
    ...(trip.stops.length ? [`stops: ${trip.stops.map((s) => s.place.name).join(' then ')}`] : []),
    ...(trip.arriveBy ? [`arrive by ${trip.arriveBy}`] : []),
  ].join('; ')
}
