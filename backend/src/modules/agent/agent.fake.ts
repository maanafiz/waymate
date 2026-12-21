// Test fakes: a scripted model, a place search and a memory store. No test calls a real model or Google.
import assert from 'node:assert/strict'
import { createLogger } from '../../core/logger.js'
import type { LlmMessage, LlmProvider, LlmReply, ToolResult } from '../../providers/llmProvider.js'
import type { PlaceCandidate, PlaceProvider } from '../../providers/placeProvider.js'
import type { ComputedRoute, RouteProvider } from '../../providers/routeProvider.js'
import type { TripRequest } from '../../shared/schemas.js'
import type { ChatTurn, ConversationStore } from './conversationStore.js'
import type { AgentRun, RunLogStore } from './runLog.js'

export const silent = createLogger({ level: 'silent' })

export function memoryStore() {
  const saved: ChatTurn[] = []
  const store: ConversationStore = {
    recent: async (_user, _id, limit) => saved.slice(-limit),
    append: async (_user, _id, messages) => void saved.push(...messages),
  }
  return { store, saved }
}

export function memoryRunLog() {
  const runs: AgentRun[] = []
  const runLog: RunLogStore = { save: async (run) => void runs.push(structuredClone(run)) }
  return { runLog, runs }
}

export const call = (name: string, args: unknown = {}, id = `${name}-${Math.random()}`) => ({ id, name, args })

type Step = Partial<LlmReply> | ((req: Parameters<LlmProvider['reply']>[0]) => Partial<LlmReply>)

/** A model that gives these replies in order. `requests` is what it was asked each time. */
export function scriptedLlm(...steps: Step[]) {
  const requests: Parameters<LlmProvider['reply']>[0][] = []
  const llm: LlmProvider = {
    model: 'fake',
    reply: async (req, opts) => {
      requests.push(structuredClone(req))
      const step = steps[requests.length - 1] ?? assert.fail('the model was called once too often')
      const reply = { text: '', toolCalls: [], inputTokens: 1, outputTokens: 1, ...(typeof step === 'function' ? step(req) : step) }
      if (reply.text) opts?.onText?.(reply.text)
      return reply
    },
  }
  return { llm, requests }
}

/** The results the model was given for its last tool calls. */
export function lastResults(messages: LlmMessage[]): ToolResult[] {
  const last = messages.at(-1)
  return last?.role === 'tool' ? last.results : assert.fail('the last message holds no tool results')
}

export const place = (placeId: string, name: string, lat = 47.56, lng = -52.71): PlaceCandidate => ({
  placeId,
  name,
  address: `${name}, St. John's`,
  lat,
  lng,
  distanceM: 1234,
  wheelchairParking: null,
})

export const fakePlaces = (
  searchPlaces: PlaceProvider['searchPlaces'] = async () => [],
  searchAlongRoute: PlaceProvider['searchAlongRoute'] = async () => [],
  addressAt: PlaceProvider['addressAt'] = async () => null,
): PlaceProvider => ({ source: 'fake', searchPlaces, searchAlongRoute, addressAt })

/** A route of this many minutes and 10 km per leg, shared out evenly. */
export function fakeRoutes(totalMinutes = 20, fail?: () => Error | undefined) {
  const requests: TripRequest[] = []
  const provider: RouteProvider = {
    async computeRoute(req): Promise<ComputedRoute> {
      requests.push(req)
      const error = fail?.()
      if (error) throw error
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
  }
  return { provider, requests }
}
