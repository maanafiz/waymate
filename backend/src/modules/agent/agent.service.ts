import { AppError, UpstreamError } from '../../core/errors.js'
import type { Logger } from '../../core/logger.js'
import type { LlmMessage, LlmProvider, ToolResult } from '../../providers/llmProvider.js'
import type { PlaceProvider } from '../../providers/placeProvider.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import { PROMPT_VERSION, SYSTEM_PROMPT } from './agent.prompts.js'
import { MAX_KNOWN_PLACES, MAX_REPLY, type ChatReply, type ChatRequest, type KnownPlace } from './agent.schemas.js'
import type { ChatTurn, ConversationStore } from './conversationStore.js'
import { localLabel, offsetMinutes } from './localTime.js'
import { createPlaceRegistry, type PlaceRegistry } from './placeRegistry.js'
import { askUser } from './tools/askUser.js'
import { computeRoute } from './tools/computeRoute.js'
import { estimateStopDuration } from './tools/estimateStopDuration.js'
import { geocodePlace } from './tools/geocodePlace.js'
import { proposeTrip } from './tools/proposeTrip.js'
import { CallBudgetError, createToolRegistry, type RunContext } from './tools/registry.js'
import { searchNearbyPlaces } from './tools/searchNearbyPlaces.js'

/** How many earlier messages the model sees. */
export const HISTORY_LIMIT = 10

// Limits on one turn, so a confused model cannot run up time or cost.
export const MAX_ROUNDS = 6
export const MAX_PROVIDER_CALLS = 8
export const RUN_MS = 25_000
/** How often the model may put a tool's wrong arguments right. */
const MAX_REPAIRS = 2

type Part = ChatReply['parts'][number]

/** What is kept of a reply for later turns: the words and the names shown, never tool results. */
function remembered(parts: Part[]): string {
  return parts
    .map((part) => {
      if (part.type === 'text') return part.text
      if (part.type === 'place-choices') return `${part.question}\n(Places shown: ${part.places.map((p) => p.name).join('; ')})`
      const { from, stops, to } = part.request
      const via = stops.length ? `, stopping at ${stops.map((s) => s.label).join('; ')}` : ''
      const by = part.request.arriveBy ? `, to arrive by ${part.request.arriveBy}` : ''
      return `(Trip shown: from ${from.label} to ${to.label}${via}${by})`
    })
    .join('\n\n')
}

/** The message as the model sees it: with what the app knows about this moment in front, as data. */
function withContext(message: string, places: PlaceRegistry, localNow: RunContext['localNow']): string {
  const context = {
    ...(localNow && { localTime: localLabel(localNow.at, localNow.offset) }),
    ...(places.location && { here: 'available' }),
    ...(places.list().length && { knownPlaces: places.list() }),
  }
  // JSON keeps a place name on the context line, whatever it holds.
  return Object.keys(context).length ? `CONTEXT ${JSON.stringify(context)}\n\n${message}` : message
}

export function createAgentService({
  llm,
  store,
  log,
  placeProvider,
  routeProvider,
  clock = () => new Date(),
  runMs = RUN_MS,
}: {
  llm: LlmProvider | null
  store: ConversationStore
  log: Logger
  placeProvider: PlaceProvider
  routeProvider: RouteProvider
  /** Tests pass a fixed time. */
  clock?: () => Date
  runMs?: number
}) {
  const tools = createToolRegistry([
    geocodePlace(placeProvider),
    searchNearbyPlaces(placeProvider, routeProvider),
    askUser(placeProvider.source),
    estimateStopDuration(),
    computeRoute(routeProvider),
    proposeTrip(routeProvider),
  ])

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
      const timeLimit = AbortSignal.timeout(runMs)
      const runSignal = signal ? AbortSignal.any([signal, timeLimit]) : timeLimit

      const history = await store.recent(userId, conversationId, HISTORY_LIMIT)
      const places = createPlaceRegistry(request.location, request.places)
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
        routes: new Map(),
        routed: (destination) => onRoute?.(destination),
      }

      // Everything Mate says this turn, across model calls. The client never gets more than the saved reply holds.
      let text = ''
      let room = MAX_REPLY
      let inputTokens = 0
      let outputTokens = 0
      let rounds = 0

      /** Runs the model and its tools until it answers or a tool ends the turn. Returns that tool's card, if any. */
      async function run(model: LlmProvider): Promise<Part | undefined> {
        const messages: LlmMessage[] = [...history, { role: 'user', content: withContext(message, places, ctx.localNow) }]
        const invalid = new Map<string, number>()
        while (rounds < MAX_ROUNDS) {
          runSignal.throwIfAborted()
          rounds++
          let started = false
          const forward = (piece: string) => {
            if (!piece) return
            if (!started && text) piece = `\n\n${piece}`
            started = true
            const part = piece.slice(0, room)
            room -= part.length
            if (part) onText?.(part)
          }
          const reply = await model.reply(
            { instructions: SYSTEM_PROMPT, messages, tools: tools.definitions },
            { signal: runSignal, onText: forward },
          )
          inputTokens += reply.inputTokens
          outputTokens += reply.outputTokens
          if (reply.text) text = (text ? `${text}\n\n${reply.text}` : reply.text).slice(0, MAX_REPLY)
          if (!reply.toolCalls.length) return

          messages.push({ role: 'assistant', content: reply.text, toolCalls: reply.toolCalls, providerState: reply.providerState })
          const results: ToolResult[] = []
          // Counted once per model call, so calls made side by side are one attempt.
          const wrong = new Set<string>()
          for (const call of reply.toolCalls) {
            const outcome = await tools.run(call, ctx)
            runSignal.throwIfAborted()
            if ('end' in outcome) return outcome.end
            const key = tools.has(call.name) ? call.name : ''
            if ('invalid' in outcome) wrong.add(key)
            else invalid.delete(key)
            results.push({
              callId: call.id,
              name: call.name,
              ...('output' in outcome
                ? { output: outcome.output }
                : { isError: true, output: 'invalid' in outcome ? outcome.invalid : outcome }),
            })
          }
          for (const key of wrong) {
            const attempts = (invalid.get(key) ?? 0) + 1
            if (attempts > MAX_REPAIRS) throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
            invalid.set(key, attempts)
          }
          messages.push({ role: 'tool', results })
        }
        throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't finish that. Try asking for less at once.")
      }

      let card: Part | undefined
      try {
        card = await run(llm)
      } catch (err) {
        // However it surfaced, running out of this turn's time is a timeout to the client.
        if (runSignal.aborted && (runSignal.reason as Error).name === 'TimeoutError') {
          throw new UpstreamError(504, 'PROVIDER_TIMEOUT', true, 'Mate took too long to answer')
        }
        throw err
      }

      const parts: Part[] = [...(text ? [{ type: 'text' as const, text }] : []), ...(card ? [card] : [])]
      if (!parts.length) throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, "Mate couldn't answer that")
      // Saved only once there is an answer, so sending a failed message again does not duplicate it.
      const question: ChatTurn = { role: 'user', content: message }
      await store.append(userId, conversationId, [question, { role: 'assistant', content: remembered(parts) }])

      // Counts only, never what was said.
      log.info({ model: llm.model, promptVersion: PROMPT_VERSION, rounds, inputTokens, outputTokens }, 'Chat turn')
      const known = places.recent(MAX_KNOWN_PLACES)
      return { parts, ...(known.length && { places: known }) }
    },
  }
}

export type AgentService = ReturnType<typeof createAgentService>
