import { AppError, UpstreamError } from '../../core/errors.js'
import type { Logger } from '../../core/logger.js'
import type { LlmProvider } from '../../providers/llmProvider.js'
import type { PlaceProvider } from '../../providers/placeProvider.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import type { DraftPlace, TripDraftStore } from '../../shared/tripDraft.js'
import { runToolLoop } from './agent.loop.js'
import { PROMPT_VERSION, remembered, withContext } from './agent.prompts.js'
import type { ChatReply, ChatRequest, ReplyPart } from './agent.schemas.js'
import type { ConversationStore } from './conversationStore.js'
import { createMaps } from './maps.js'
import { createPlaceRegistry } from './placeRegistry.js'
import { openQuestions } from './questions.js'
import { newRun, recordRun, type RunLogStore } from './runLog.js'
import { clockFor, timesIn } from './time.js'
import { planTrip } from './trip.js'
import { tripPlaces, type Turn } from './turn.js'

/** How many earlier messages the model sees. */
const HISTORY_LIMIT = 10
const TURN_MS = 25_000
/** How people ask for the closest place. */
const NEAREST = /\b(near(by|er|est)?|close(r|st|by)?)\b/i

interface ChatOptions {
  signal?: AbortSignal
  /** What Mate is doing. */
  onStatus?: (text: string) => void
  /** Where the person was going, when the turn fails after Mate knew. */
  onFailure?: (destination?: DraftPlace) => void
}

/** One chat turn: load the trip, let the model work on it, then save the trip and the reply, and log the run. */
export function createAgentService({
  llm,
  store,
  drafts,
  log,
  placeProvider,
  routeProvider,
  runLog,
  clock = () => new Date(),
  turnMs = TURN_MS,
}: {
  llm: LlmProvider | null
  store: ConversationStore
  /** The conversation's trip between messages. */
  drafts: TripDraftStore
  log: Logger
  placeProvider: PlaceProvider
  routeProvider: RouteProvider
  runLog: RunLogStore
  /** Tests pass a fixed time. */
  clock?: () => Date
  turnMs?: number
}) {
  return {
    async chat(userId: string, request: ChatRequest, { signal, onStatus, onFailure }: ChatOptions = {}): Promise<ChatReply> {
      if (!llm) throw new AppError(503, 'CHAT_UNAVAILABLE', 'Chat is not set up on this server')
      const { conversationId, message, location, placeChoices: picked } = request
      const startedAt = performance.now()
      const timeLimit = AbortSignal.timeout(turnMs)
      const turnSignal = signal ? AbortSignal.any([signal, timeLimit]) : timeLimit

      const [history, saved] = await Promise.all([
        store.recent(userId, conversationId, HISTORY_LIMIT),
        drafts.get(userId, conversationId),
      ])
      const trip = saved?.draft ?? { stops: [] }
      const now = clockFor(clock(), request.now)
      const turn: Turn = {
        location,
        clock: now,
        heard: timesIn(message, now),
        // Their last message counts too: Mate may have asked where they start before it could search.
        wantsNearest: [message, history.filter((m) => m.role === 'user').at(-1)?.content ?? ''].some((said) => NEAREST.test(said)),
        signal: turnSignal,
        maps: createMaps(placeProvider, routeProvider, turnSignal),
        places: createPlaceRegistry([...tripPlaces(trip), ...picked.map((p) => p.place), ...request.places]),
        status: (text) => onStatus?.(text),
        savedTrip: trip,
        trip,
        unclearTimes: {},
        mustAsk: new Set(),
        givenTimes: new Set(),
        searches: new Map(picked.map(({ slot, place }) => [place.placeId, { slot, query: place.name, match: 'one', places: [place] }])),
      }

      const run = newRun({ userId, conversationId, promptVersion: PROMPT_VERSION, model: llm.model })
      try {
        if (saved) turn.plan = await planTrip(turn)
        const text = await runToolLoop(llm, [...history, { role: 'user', content: withContext(message, turn) }], turn, run)
        const questions = openQuestions(turn, !!turn.plan || run.toolCalls.length > 0)

        // Saved only now that there is an answer, so a failed message changed nothing and can be sent again.
        const changed = JSON.stringify(turn.trip) !== JSON.stringify(trip)
        const tripId = changed ? await drafts.save(userId, conversationId, turn.trip) : saved?.id
        // Code shows the trip whenever it is ready, so Mate can never promise a card that is not there.
        const card: ReplyPart | undefined = questions ?? (turn.plan?.card && { ...turn.plan.card, tripId })
        const parts: ReplyPart[] = [{ type: 'text', text }, ...(card ? [card] : [])]
        await store.append(userId, conversationId, [
          { role: 'user', content: message },
          { role: 'assistant', content: remembered(parts) },
        ])
        run.outcome = questions ? 'asked' : card ? 'proposed' : 'answered'
        return { parts, places: turn.places.latest() }
      } catch (err) {
        onFailure?.(turn.trip.destination)
        // However it surfaced, running out of this turn's time is a timeout to the person.
        const outOfTime = turnSignal.aborted && (turnSignal.reason as Error).name === 'TimeoutError'
        const failure = outOfTime ? new UpstreamError(504, 'PROVIDER_TIMEOUT', true, 'Mate took too long to answer') : err
        if (failure instanceof AppError) run.errorCode = failure.code
        if (run.errorCode === 'PROVIDER_TIMEOUT') run.outcome = 'timeout'
        else if (turnSignal.aborted) run.outcome = 'cancelled'
        // Unless the loop already said why it gave up.
        else if (failure instanceof UpstreamError && run.outcome === 'error') run.outcome = 'model_error'
        throw failure
      } finally {
        run.latencyMs = Math.round(performance.now() - startedAt)
        // A turn that never reached the model is not a run.
        if (run.rounds) await recordRun(run, runLog, log)
      }
    },
  }
}

export type AgentService = ReturnType<typeof createAgentService>
