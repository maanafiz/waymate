// The agent with a scripted model, fake Google and memory stores, for the tests and the evaluation.
import assert from 'node:assert/strict'
import { createLogger } from '../../core/logger.js'
import type { LlmProvider, LlmReply } from '../../providers/llmProvider.js'
import type { PlaceCandidate, PlaceProvider } from '../../providers/placeProvider.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import type { TripRequest } from '../../shared/schemas.js'
import type { TripDraft, TripDraftStore } from '../../shared/tripDraft.js'
import { createAgentService } from './agent.service.js'
import type { ChatTurn, ConversationStore } from './conversationStore.js'
import type { AgentRun, RunLogStore } from './runLog.js'

/** Thursday, 2:05 pm in St. John's. */
export const NOW = '2026-12-24T14:05:00-03:30'
export const HOME = { lat: 47.57, lng: -52.73 }
export const CONVERSATION = '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10'
export const DRAFT_ID = '7d1f3c2a-4b5e-4f60-8a71-9b2c3d4e5f60'

type ModelRequest = Parameters<LlmProvider['reply']>[0]
type Step = Partial<LlmReply> | ((req: ModelRequest) => Partial<LlmReply>)

let callIds = 0
export const call = (name: string, args: unknown = {}) => ({ id: `call-${++callIds}`, name, args })
/** One round of the model: these tool calls. */
export const does = (...toolCalls: ReturnType<typeof call>[]): Partial<LlmReply> => ({ toolCalls })
/** The round that ends the turn. */
export const says = (text: string, questions?: object[]) => does(call('reply', { text, ...(questions && { questions }) }))

/** A model that gives these replies in order. `requests` is what it was asked each time. */
export function scriptedLlm(...steps: Step[]) {
  const requests: ModelRequest[] = []
  const llm: LlmProvider = {
    model: 'fake',
    async reply(req) {
      requests.push(structuredClone(req))
      const step = steps[requests.length - 1] ?? assert.fail('the model was called once too often')
      return { text: '', toolCalls: [], inputTokens: 1, outputTokens: 1, ...(typeof step === 'function' ? step(req) : step) }
    },
  }
  return { llm, requests }
}

export const place = (placeId: string, name: string, lat = 47.56, lng = -52.71, extra: Partial<PlaceCandidate> = {}): PlaceCandidate => ({
  placeId,
  name,
  address: `${name}, St. John's`,
  lat,
  lng,
  distanceM: 1234,
  wheelchairParking: null,
  ...extra,
})

/** Finds places by the text searched for, and notes where it was asked to look. */
export function fakePlaces(find: (text: string) => PlaceCandidate[]) {
  const searches: { text: string; where: 'route' | 'around' | 'anywhere' }[] = []
  const provider: PlaceProvider = {
    source: 'fake',
    async searchPlaces({ text, near }) {
      searches.push({ text, where: near ? 'around' : 'anywhere' })
      return structuredClone(find(text))
    },
    async searchAlongRoute({ text }) {
      searches.push({ text, where: 'route' })
      return structuredClone(find(text))
    },
  }
  return { provider, searches }
}

/** A route of this many minutes and 10 km per leg, shared out evenly. */
export const fakeRoutes = (totalMinutes = 20): RouteProvider => ({
  async computeRoute(req: TripRequest) {
    const points = [...req.stops, req.to]
    return {
      origin: req.from,
      stops: points.map((p) => ({ ...p, legKm: 10, legMinutes: totalMinutes / points.length, steps: [] })),
      path: [req.from, req.to].map(({ lat, lng }) => ({ lat, lng })),
      totalKm: 10 * points.length,
      totalMinutes,
      source: 'fake',
    }
  },
})

/** The real agent service on these fakes. `chat` sends one message from HOME at NOW. */
export function testAgent({
  llm,
  places = fakePlaces(() => []).provider,
  routes = fakeRoutes(),
  draft,
  turnMs,
}: {
  llm: LlmProvider
  places?: PlaceProvider
  routes?: RouteProvider
  draft?: TripDraft
  turnMs?: number
}) {
  const messages: (ChatTurn & { userId: string })[] = []
  const store: ConversationStore = {
    recent: async (userId, _id, limit) =>
      messages.filter((m) => m.userId === userId).slice(-limit).map(({ role, content }) => ({ role, content })),
    append: async (userId, _id, turns) => void messages.push(...turns.map((t) => ({ ...t, userId }))),
  }
  const state = { messages, runs: [] as AgentRun[], draft }
  const drafts: TripDraftStore = {
    get: async () => (state.draft ? { id: DRAFT_ID, draft: structuredClone(state.draft) } : null),
    // Through JSON, as the database keeps it.
    save: async (_user, _id, saved) => ((state.draft = JSON.parse(JSON.stringify(saved))), DRAFT_ID),
    remove: async () => void (state.draft = undefined),
  }
  const runLog: RunLogStore = { save: async (run) => void state.runs.push(structuredClone(run)) }
  const agent = createAgentService({
    llm,
    store,
    drafts,
    runLog,
    log: createLogger({ level: 'silent' }),
    placeProvider: places,
    routeProvider: routes,
    clock: () => new Date(NOW),
    turnMs,
  })
  const chat = (message: string, extra: Partial<Parameters<typeof agent.chat>[1]> = {}, options?: Parameters<typeof agent.chat>[2], userId = 'u1') =>
    agent.chat(userId, { conversationId: CONVERSATION, message, now: NOW, location: HOME, places: [], placeChoices: [], ...extra }, options)
  return { chat, state }
}
