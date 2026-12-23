import { AppError, NoRouteError, UpstreamError } from '../../core/errors.js'
import { ST_JOHNS, type DefaultArea } from './searchArea.js'
import type { Logger } from '../../core/logger.js'
import type { LlmProvider } from '../../providers/llmProvider.js'
import type { PlaceProvider } from '../../providers/placeProvider.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import type { TripDraft, TripDraftStore } from '../../shared/tripDraft.js'
import { newLoopStats, runToolLoop, type Part } from './agent.loop.js'
import { PROMPT_VERSION, remembered, SYSTEM_PROMPT, withContext } from './agent.prompts.js'
import { MAX_KNOWN_PLACES, type ChatReply, type ChatRequest, type KnownPlace } from './agent.schemas.js'
import type { ChatTurn, ConversationStore } from './conversationStore.js'
import { offsetMinutes } from './localTime.js'
import { createPlaceRegistry } from './placeRegistry.js'
import type { AgentRun, RunLogStore, RunOutcome } from './runLog.js'
import { askUser, pendingChoicesCard } from './tools/askUser.js'
import { CallBudgetError, createToolRegistry, type RunContext } from './tools/registry.js'
import { searchPlaces } from './tools/searchPlaces.js'
import { showTrip } from './tools/showTrip.js'
import { updateTrip } from './tools/updateTrip.js'
import { draftPlaces, withConfirmedTimes } from './tripDraft.js'
import { driveCheck, resolveDraft } from './tripPlanning.js'

export { MAX_ROUNDS } from './agent.loop.js'

/** In currentTrip when the drive could not be worked out at the start of the turn. */
export const DRIVE_NOT_CHECKED = 'The drive could not be worked out at the start of this message: update_trip works it out again.'

/** How many earlier messages the model sees. */
export const HISTORY_LIMIT = 10

// Limits on one turn, so a confused model cannot run up time or cost. The round limit is in agent.loop.ts.
export const MAX_PROVIDER_CALLS = 8
const RUN_MS = 25_000

/** One chat turn: history, the trip and context in, the tool loop, then the trip and the reply saved and the run logged. */
export function createAgentService({
  llm,
  store,
  drafts,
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
  /** The conversation's trip between messages. */
  drafts: TripDraftStore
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
    updateTrip(routeProvider),
    showTrip(routeProvider),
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
      const [history, saved, address] = await Promise.all([
        store.recent(userId, conversationId, HISTORY_LIMIT),
        drafts.get(userId, conversationId),
        request.location ? placeProvider.addressAt(request.location, runSignal) : null,
      ])
      // A new trip starts where the person is, when the app knows.
      const loaded: TripDraft = saved?.draft ?? (request.location ? { start: 'here', stops: [] } : { stops: [] })
      // Times set on the trip times card win over anything said before.
      const trip = request.tripTimes ? withConfirmedTimes(loaded, request.tripTimes) : loaded
      // The trip's places come first: they are the most relevant.
      const places = createPlaceRegistry(request.location, [...draftPlaces(trip), ...(request.places ?? [])], address)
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
        trip,
        pending: new Map(),
        routes: new Map(),
        routed: (destination) => onRoute?.(destination),
      }
      // The drive for a trip that has a start and a destination, so "how long?" needs no tool call. Never fails the turn.
      let check: Record<string, unknown> | undefined
      const resolved = resolveDraft(trip, ctx)
      if (!('missing' in resolved)) {
        try {
          const { legs: _legs, ...drive } = await driveCheck(trip, resolved, ctx, routeProvider)
          check = drive
        } catch (err) {
          if (runSignal.aborted) throw err
          const { name, code } = err as Error & { code?: string }
          if (!(err instanceof NoRouteError)) log.warn({ error: name, code }, 'Trip not checked at the start of the turn')
          check = { note: err instanceof NoRouteError ? 'There is no driving route for this trip: ask what to change.' : DRIVE_NOT_CHECKED }
        }
      }
      const stats = newLoopStats()

      // What to log if something not foreseen here goes wrong.
      let outcome: RunOutcome = 'error'
      let errorCode: string | null = null
      try {
        const { text, card: toolCard } = await runToolLoop(
          {
            llm,
            instructions: SYSTEM_PROMPT,
            tools,
            messages: [...history, { role: 'user', content: withContext(message, places, ctx.localNow, trip, request.placeChoices, check) }],
            ctx,
            onText,
          },
          stats,
        )
        // Choices the model left open still reach the person: code shows them, below the model's words.
        const codeCard = toolCard ? undefined : pendingChoicesCard(ctx, placeProvider.source)
        if (codeCard) stats.toolCalls.push({ name: 'code_card', ok: true, ms: 0 })
        const card = toolCard ?? codeCard
        if (!text && !card) throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
        // Saved only once there is an answer: the trip first, then the messages. Sending a failed message again
        // changes nothing, and a turn that fails between the two is safe to send again, as the changes apply the same.
        const unchanged = JSON.stringify(ctx.trip) === JSON.stringify(saved?.draft ?? loaded)
        const tripId = unchanged ? saved?.id : await drafts.save(userId, conversationId, ctx.trip)
        const shown = card?.type === 'trip-plan' && tripId ? { ...card, tripId } : card
        const parts: Part[] = [...(text ? [{ type: 'text' as const, text }] : []), ...(shown ? [shown] : [])]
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
