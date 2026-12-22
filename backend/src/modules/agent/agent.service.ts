import { AppError, UpstreamError } from '../../core/errors.js'
import { ST_JOHNS, type DefaultArea } from './searchArea.js'
import type { Logger } from '../../core/logger.js'
import type { LlmProvider } from '../../providers/llmProvider.js'
import type { PlaceProvider } from '../../providers/placeProvider.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import { newLoopStats, runToolLoop, type Part } from './agent.loop.js'
import { PROMPT_VERSION, remembered, SYSTEM_PROMPT, withContext } from './agent.prompts.js'
import { MAX_KNOWN_PLACES, type ChatReply, type ChatRequest, type KnownPlace } from './agent.schemas.js'
import type { ChatTurn, ConversationStore } from './conversationStore.js'
import { offsetMinutes } from './localTime.js'
import { createPlaceRegistry } from './placeRegistry.js'
import type { AgentRun, RunLogStore, RunOutcome } from './runLog.js'
import { askTripTimes } from './tools/askTripTimes.js'
import { askUser } from './tools/askUser.js'
import { computeRoute } from './tools/computeRoute.js'
import { proposeTrip } from './tools/proposeTrip.js'
import { CallBudgetError, createToolRegistry, type RunContext } from './tools/registry.js'
import { searchPlaces } from './tools/searchPlaces.js'

export { MAX_ROUNDS } from './agent.loop.js'

/** How many earlier messages the model sees. */
export const HISTORY_LIMIT = 10

// Limits on one turn, so a confused model cannot run up time or cost. The round limit is in agent.loop.ts.
export const MAX_PROVIDER_CALLS = 8
export const RUN_MS = 25_000

/** One chat turn: history and context in, the tool loop, then the reply saved and the run logged. */
export function createAgentService({
  llm,
  store,
  log,
  placeProvider,
  routeProvider,
  runLog,
  defaultArea = ST_JOHNS,
  clock = () => new Date(),
  runMs = RUN_MS,
}: {
  llm: LlmProvider | null
  store: ConversationStore
  log: Logger
  placeProvider: PlaceProvider
  routeProvider: RouteProvider
  runLog: RunLogStore
  /** Where searches look when the person's location is not known. */
  defaultArea?: DefaultArea
  /** Tests pass a fixed time. */
  clock?: () => Date
  runMs?: number
}) {
  const tools = createToolRegistry([
    searchPlaces(placeProvider, routeProvider, defaultArea),
    askUser(placeProvider.source),
    computeRoute(routeProvider),
    askTripTimes(),
    proposeTrip(routeProvider),
  ])

  /** A turn must not fail because it could not be written down. */
  async function record(run: AgentRun) {
    const { userId: _user, conversationId: _conversation, ...counts } = run
    log.info(counts, 'Chat turn')
    try {
      await runLog.save(run)
    } catch (err) {
      // The name and code only: a database message can repeat the row.
      const { name, code } = err as Error & { code?: string }
      log.warn({ error: name, code }, 'Run log not saved')
    }
  }

  return {
    async chat(
      userId: string,
      request: ChatRequest,
      {
        signal,
        onText,
        onStatus,
        onRoute,
      }: {
        signal?: AbortSignal
        onText?: (text: string) => void
        onStatus?: (text: string) => void
        /** Where the trip is going, as soon as there is a route to it. */
        onRoute?: (destination: KnownPlace) => void
      } = {},
    ): Promise<ChatReply> {
      if (!llm) throw new AppError(503, 'CHAT_UNAVAILABLE', 'Chat is not set up on this server')

      const { conversationId, message } = request
      const startedAt = performance.now()
      const timeLimit = AbortSignal.timeout(runMs)
      const runSignal = signal ? AbortSignal.any([signal, timeLimit]) : timeLimit

      // Looked up on every message, so it follows someone who is on the move. Not one of the model's provider calls.
      const [history, address] = await Promise.all([
        store.recent(userId, conversationId, HISTORY_LIMIT),
        request.location ? placeProvider.addressAt(request.location, runSignal) : null,
      ])
      const places = createPlaceRegistry(request.location, request.places, address)
      let providerCalls = 0
      const ctx: RunContext = {
        places,
        signal: runSignal,
        spend() {
          if (providerCalls >= MAX_PROVIDER_CALLS) throw new CallBudgetError()
          providerCalls++
        },
        status: (text) => onStatus?.(text),
        ...(request.now && { localNow: { at: clock(), offset: offsetMinutes(request.now) } }),
        ...(request.tripTimes && { confirmedTimes: request.tripTimes }),
        routes: new Map(),
        routed: (destination) => onRoute?.(destination),
      }
      const stats = newLoopStats()

      // What to log if something not foreseen here goes wrong.
      let outcome: RunOutcome = 'error'
      let errorCode: string | null = null
      try {
        const { text, card } = await runToolLoop(
          {
            llm,
            instructions: SYSTEM_PROMPT,
            tools,
            messages: [...history, { role: 'user', content: withContext(message, places, ctx.localNow, ctx.confirmedTimes, request.placeChoices) }],
            ctx,
            onText,
          },
          stats,
        )
        const parts: Part[] = [...(text ? [{ type: 'text' as const, text }] : []), ...(card ? [card] : [])]
        if (!parts.length) throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
        // Saved only once there is an answer, so sending a failed message again does not duplicate it.
        const question: ChatTurn = { role: 'user', content: message }
        await store.append(userId, conversationId, [question, { role: 'assistant', content: remembered(parts) }])

        // A question to the person, whether places or times, is 'asked'.
        outcome = card?.type === 'place-choices' || card?.type === 'trip-times' ? 'asked' : card?.type === 'trip-plan' ? 'proposed' : 'answered'
        const known = places.recent(MAX_KNOWN_PLACES)
        return { parts, ...(known.length && { places: known }) }
      } catch (err) {
        // However it surfaced, running out of this turn's time is a timeout to the client.
        const outOfTime = runSignal.aborted && (runSignal.reason as Error).name === 'TimeoutError'
        const failure = outOfTime ? new UpstreamError(504, 'PROVIDER_TIMEOUT', true, 'Mate took too long to answer') : err
        if (failure instanceof AppError) errorCode = failure.code
        if (outOfTime || errorCode === 'PROVIDER_TIMEOUT') outcome = 'timeout'
        else if (runSignal.aborted) outcome = 'cancelled'
        else if (stats.gaveUp) outcome = stats.gaveUp
        else if (failure instanceof UpstreamError) outcome = 'model_error'
        throw failure
      } finally {
        // Counts only, never what was said. A turn that never reached the model is not a run.
        if (stats.rounds) {
          await record({
            userId,
            conversationId,
            promptVersion: PROMPT_VERSION,
            model: llm.model,
            rounds: stats.rounds,
            toolCalls: stats.toolCalls,
            inputTokens: stats.inputTokens,
            outputTokens: stats.outputTokens,
            latencyMs: Math.round(performance.now() - startedAt),
            outcome,
            errorCode,
          })
        }
      }
    },
  }
}

export type AgentService = ReturnType<typeof createAgentService>
