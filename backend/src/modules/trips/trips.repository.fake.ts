import type { Executor } from '../../core/db/kysely.js'
import type { ComputedRoute, RouteProvider } from '../../providers/routeProvider.js'
import type { TripRequest } from '../../shared/schemas.js'
import type { TripDraft, TripDraftStore } from '../../shared/tripDraft.js'
import type { StopExtras, StopRecord, TripRecord, TripsRepository } from './trips.repository.js'

// Test doubles for the trips service: an in-memory repository and a deterministic route provider.

type StoredTrip = TripRecord & { userId: string; clientRequestId: string; deletedAt: Date | null; stops: StopRecord[] }

const lexLess = (a: string[], b: string[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]
  return false
}

/** In memory. Drafts are kept apart from `trips`, as the live_trips view keeps them apart in the database. */
export function createFakeTripsRepository() {
  const trips = new Map<string, StoredTrip>()
  const drafts = new Map<string, { userId: string; conversationId: string; draft: TripDraft; startedAs?: string }>()
  let seq = 0
  const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`
  const tx = {} as Executor
  const live = (userId: string, id: string, includeDeleted = false) => {
    const t = trips.get(id)
    return t && t.userId === userId && (includeDeleted || !t.deletedAt) ? t : undefined
  }
  const record = (t: StoredTrip): TripRecord => ({
    id: t.id,
    name: t.name,
    date: t.date,
    departedAt: t.departedAt,
    km: t.km,
    minutes: t.minutes,
    status: t.status,
    origin: { ...t.origin },
    to: t.stops.at(-1)!.label,
    arriveBy: t.arriveBy,
    path: t.path,
    routeSource: t.routeSource,
    endedAt: t.endedAt,
    createdAt: t.createdAt,
  })
  const stopsOf = (route: ComputedRoute, { keep = new Map<number, Date>(), plannedMinutes = [] }: StopExtras = {}): StopRecord[] =>
    route.stops.map((s, i) => ({
      id: uuid(),
      position: i,
      kind: i === route.stops.length - 1 ? 'destination' : 'stop',
      label: s.label,
      lat: s.lat,
      lng: s.lng,
      legKm: s.legKm,
      legMinutes: s.legMinutes,
      steps: s.steps,
      arrivedAt: keep.get(i) ?? null,
      plannedMinutes: i === route.stops.length - 1 ? null : (plannedMinutes[i] ?? null),
    }))
  const origin = (route: ComputedRoute, gps: boolean) => ({ ...route.origin, gps })

  const repo: TripsRepository = {
    transaction: (fn) => fn(tx),

    async findTrip(userId, id, { includeDeleted = false } = {}) {
      const t = live(userId, id, includeDeleted)
      return t && record(t)
    },
    async findStops(userId, tripId) {
      const t = trips.get(tripId)
      return t && t.userId === userId ? t.stops.map((s) => ({ ...s })) : []
    },
    async findStatus(userId, id) {
      return live(userId, id)?.status
    },
    async listTrips(userId, { after, take, withPath }) {
      return [...trips.values()]
        .filter((t) => t.userId === userId && !t.deletedAt)
        .filter((t) => !after || lexLess([t.date, t.departedAt, t.id], after))
        .sort((a, b) => (lexLess([a.date, a.departedAt, a.id], [b.date, b.departedAt, b.id]) ? 1 : -1))
        .slice(0, take)
        .map((t) => ({ ...record(t), path: withPath ? t.path : null }))
    },
    async countActive(userId) {
      return [...trips.values()].filter((t) => t.userId === userId && !t.deletedAt).length
    },
    async findLegs(userId, tripIds) {
      return tripIds.flatMap((id) => {
        const t = trips.get(id)
        if (!t || t.userId !== userId) return []
        return t.stops.map(({ steps: _steps, ...s }) => ({ ...s, tripId: id }))
      })
    },
    async findIdByClientRequest(userId, key) {
      return [...trips.values()].find((t) => t.userId === userId && t.clientRequestId === key)?.id
    },

    async insertTrip(_tx, n) {
      if ([...trips.values()].some((t) => t.userId === n.userId && t.clientRequestId === n.clientRequestId)) return null
      const id = uuid()
      trips.set(id, {
        id,
        userId: n.userId,
        clientRequestId: n.clientRequestId,
        name: n.name,
        date: n.date,
        departedAt: n.departedAt,
        arriveBy: n.arriveBy,
        km: n.route.totalKm,
        minutes: n.route.totalMinutes,
        status: 'in_progress',
        origin: origin(n.route, n.gps),
        to: '',
        path: n.route.path,
        routeSource: n.route.source,
        endedAt: null,
        createdAt: new Date('2026-12-20T12:00:00Z'),
        deletedAt: null,
        stops: [],
      })
      return id
    },
    async linkDraft(_tx, userId, draftId, tripId) {
      const d = drafts.get(draftId)
      if (d?.userId === userId) d.startedAs = tripId
    },
    async deleteStartedDraft(_tx, userId, tripId) {
      for (const [id, d] of drafts) if (d.userId === userId && d.startedAs === tripId) drafts.delete(id)
    },
    async insertStops(_tx, tripId, route, extras) {
      trips.get(tripId)!.stops = stopsOf(route, extras)
    },
    async lockTrip(_tx, userId, id) {
      const t = live(userId, id)
      return t && { id: t.id, name: t.name, status: t.status }
    },
    async findStopsForReplace(_tx, tripId) {
      return (trips.get(tripId)?.stops ?? []).map((s) => ({
        position: s.position,
        kind: s.kind,
        label: s.label,
        arrivedAt: s.arrivedAt,
      }))
    },
    async updateRoute(_tx, u) {
      const t = trips.get(u.id)!
      Object.assign(t, {
        name: u.name,
        arriveBy: u.arriveBy,
        km: u.route.totalKm,
        minutes: u.route.totalMinutes,
        origin: origin(u.route, u.gps),
        path: u.route.path,
        routeSource: u.route.source,
      })
    },
    async deleteStops(_tx, tripId) {
      trips.get(tripId)!.stops = []
    },
    async patchTrip(_tx, p) {
      const t = trips.get(p.id)!
      if (p.name !== undefined) t.name = p.name
      if (p.status !== undefined) t.status = p.status
      if (p.finishing) t.endedAt = new Date('2026-12-20T13:00:00Z')
    },
    async lockStop(_tx, tripId, stopId) {
      const s = trips.get(tripId)?.stops.find((x) => x.id === stopId)
      return s && { arrivedAt: s.arrivedAt }
    },
    async markStopArrived(_tx, stopId) {
      for (const t of trips.values()) for (const s of t.stops) if (s.id === stopId) s.arrivedAt = new Date()
    },
    async softDelete(userId, id) {
      const t = trips.get(id)
      if (!t || t.userId !== userId) return false
      t.deletedAt ??= new Date()
      return true
    },
    async restore(userId, id) {
      const t = trips.get(id)
      if (!t || t.userId !== userId) return false
      t.deletedAt = null
      return true
    },
  }
  const draftStore: TripDraftStore = {
    async get(userId, conversationId) {
      const found = [...drafts].find(([, d]) => d.userId === userId && d.conversationId === conversationId)
      return found ? { id: found[0], draft: structuredClone(found[1].draft) } : null
    },
    async save(userId, conversationId, draft) {
      const id = (await draftStore.get(userId, conversationId))?.id ?? uuid()
      drafts.set(id, { userId, conversationId, draft: structuredClone(draft) })
      return id
    },
    async remove(userId, conversationId) {
      for (const [id, d] of drafts) if (d.userId === userId && d.conversationId === conversationId) drafts.delete(id)
    },
  }
  return { repo, trips, drafts, draftStore }
}

/** Deterministic routes: one leg per place, path through the places, source "fake". */
export const fakeRouteProvider: RouteProvider = {
  async computeRoute(req: TripRequest): Promise<ComputedRoute> {
    const places = [...req.stops, req.to]
    return {
      origin: { label: req.from.label, lat: req.from.lat, lng: req.from.lng },
      stops: places.map((p, i) => ({
        ...p,
        legKm: 1 + i,
        legMinutes: 2 + i,
        steps: [{ instruction: `Drive to ${p.label}`, maneuver: 'arrive', distanceM: 1000, minutes: 2, pathIndex: i }],
      })),
      path: [req.from, ...places].map(({ lat, lng }) => ({ lat, lng })),
      totalKm: places.reduce((s, _, i) => s + 1 + i, 0),
      totalMinutes: places.reduce((s, _, i) => s + 2 + i, 0),
      source: 'fake',
    }
  },
}
