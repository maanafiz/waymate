import type { z } from 'zod'
import { AppError, notFound } from '../../core/errors.js'
import type { Db } from '../../core/db/pool.js'
import type { LatLng } from '../../core/lib/geo.js'
import { decodePath } from '../../core/lib/polyline.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import type { Place, TripRequest } from '../../shared/schemas.js'
import type { Row, TripsRepository } from './trips.repository.js'
import type { CreateTripBody, patchTripBody, ReplaceTripBody, TripDetail, TripSummary } from './trips.schemas.js'

// ---------- mapping rows to API shapes ----------

const summaryFrom = (r: Row): TripSummary => ({
  id: r.id,
  name: r.name,
  date: r.trip_date,
  departedAt: r.departed_at,
  km: r.total_km,
  minutes: r.total_minutes,
  from: r.origin_label,
  to: r.to_label,
  status: r.status,
})

/** Keep about 30 evenly spaced points of a path (always the first and the last). */
function thumbnail(path: LatLng[], max = 30): LatLng[] {
  if (path.length <= max) return path
  return Array.from({ length: max }, (_, i) => path[Math.round((i * (path.length - 1)) / (max - 1))])
}

/** Is a stored trip the same request as this body? Used to spot a reused id with a different body. */
function samePlaces(trip: TripDetail, req: TripRequest) {
  const places = [...req.stops, req.to]
  const same = (a: { label: string | null; lat: number | null; lng: number | null }, b: Place) =>
    a.label === b.label && a.lat === b.lat && a.lng === b.lng
  return (
    same(trip.origin, req.from) &&
    trip.origin.gps === req.from.gps &&
    trip.legs.length === places.length &&
    trip.legs.every((l, i) => same({ label: l.label, lat: l.stop.lat, lng: l.stop.lng }, places[i])) &&
    (trip.arriveBy ?? null) === (req.arriveBy ?? null)
  )
}

const notEditable = () =>
  new AppError(409, 'TRIP_NOT_EDITABLE', 'Only trips that are in progress can be edited')

/** The trip rules: ownership, idempotent create, what can change when. All SQL is in the repository. */
export function createTripsService({ repo, routeProvider }: { repo: TripsRepository; routeProvider: RouteProvider }) {
  async function getTripDetail(userId: string, id: string, { includeDeleted = false } = {}): Promise<TripDetail> {
    const summary = await repo.findSummary(id, userId, includeDeleted)
    if (!summary) throw notFound('Trip')
    const [t, stops] = await Promise.all([repo.findDetailColumns(id), repo.findStops(id)])
    return {
      ...summaryFrom(summary),
      arriveBy: t.arrive_by ? String(t.arrive_by) : null,
      origin: { label: summary.origin_label, lat: t.origin_lat, lng: t.origin_lng, gps: t.origin_gps },
      legs: stops.map((s) => ({
        id: s.id,
        label: s.label,
        kind: s.kind,
        distanceKm: s.leg_km,
        minutes: s.leg_minutes,
        stop: { label: s.label, lat: s.lat, lng: s.lng },
        steps: s.steps,
        arrivedAt: s.arrived_at ? s.arrived_at.toISOString() : null,
      })),
      path: decodePath(t.path_encoded),
      routeSource: t.route_source,
      endedAt: t.ended_at ? t.ended_at.toISOString() : null,
      createdAt: t.created_at.toISOString(),
    }
  }

  async function listTrips(userId: string, limit: number, cursor?: string, includeLegs = false) {
    let after: [string, string, string] | null = null
    if (cursor) {
      try {
        after = JSON.parse(Buffer.from(cursor, 'base64url').toString())
        if (!Array.isArray(after) || after.length !== 3) throw new Error()
      } catch {
        throw new AppError(400, 'BAD_CURSOR', 'Invalid cursor')
      }
    }
    const rows = await repo.listSummaries(userId, after, limit + 1)
    const page = rows.slice(0, limit)
    const last = page.at(-1)
    const total = await repo.countActive(userId)
    const extras = new Map<string, Row>()
    const legsByTrip = new Map<string, Row[]>()
    if (includeLegs && page.length > 0) {
      const ids = page.map((r) => r.id)
      const [origins, stops] = await Promise.all([repo.findOrigins(ids), repo.findLegs(ids)])
      origins.forEach((o) => extras.set(o.id, o))
      stops.forEach((s) => legsByTrip.set(s.trip_id, [...(legsByTrip.get(s.trip_id) ?? []), s]))
    }
    return {
      trips: page.map((r) => ({
        ...summaryFrom(r),
        ...(includeLegs && {
          origin: {
            label: r.origin_label,
            lat: extras.get(r.id)?.origin_lat ?? null,
            lng: extras.get(r.id)?.origin_lng ?? null,
            gps: extras.get(r.id)?.origin_gps ?? false,
          },
          thumb: thumbnail(decodePath(extras.get(r.id)?.path_encoded ?? '')),
          legs: (legsByTrip.get(r.id) ?? []).map((s) => ({
            id: s.id,
            label: s.label,
            kind: s.kind,
            distanceKm: s.leg_km,
            minutes: s.leg_minutes,
            stop: { label: s.label, lat: s.lat, lng: s.lng },
            arrivedAt: s.arrived_at ? s.arrived_at.toISOString() : null,
          })),
        }),
      })),
      total,
      nextCursor:
        rows.length > limit && last
          ? Buffer.from(JSON.stringify([last.trip_date, last.departed_at, last.id])).toString('base64url')
          : null,
    }
  }

  async function replay(userId: string, id: string, body: CreateTripBody) {
    const trip = await getTripDetail(userId, id, { includeDeleted: true })
    if (!samePlaces(trip, body)) {
      throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'clientRequestId was already used with a different trip')
    }
    return { trip, created: false }
  }

  /** Idempotent on clientRequestId: a retry returns the first trip; the same id with a different body is a 409. */
  async function createTrip(userId: string, body: CreateTripBody, signal?: AbortSignal) {
    const existing = await repo.findIdByClientRequest(userId, body.clientRequestId)
    if (existing) return replay(userId, existing, body)

    const route = await routeProvider.computeRoute(body, signal)
    const now = new Date()
    const date = body.date ?? now.toISOString().slice(0, 10)
    const departedAt = body.departedAt ?? now.toTimeString().slice(0, 5)

    const id = await repo.transaction(async (db) => {
      const tripId = await repo.insertTrip(db, {
        userId,
        clientRequestId: body.clientRequestId,
        name: body.name ?? body.to.label,
        date,
        departedAt,
        arriveBy: body.arriveBy ?? null,
        route,
        gps: body.from.gps,
      })
      if (tripId === null) return null // a parallel retry won the race
      await repo.insertStops(db, tripId, route)
      return tripId
    })

    if (id === null) {
      return replay(userId, (await repo.findIdByClientRequest(userId, body.clientRequestId))!, body)
    }
    return { trip: await getTripDetail(userId, id), created: true }
  }

  async function lockTrip(db: Db, userId: string, id: string) {
    const trip = await repo.lockTrip(db, id, userId)
    if (!trip) throw notFound('Trip')
    return trip
  }

  async function replaceTrip(userId: string, id: string, body: ReplaceTripBody, signal?: AbortSignal) {
    // Cheap early check so we don't compute a route for a trip that can't change.
    const current = await getTripDetail(userId, id)
    if (current.status !== 'in_progress') throw notEditable()

    const route = await routeProvider.computeRoute(body, signal)

    await repo.transaction(async (db) => {
      const locked = await lockTrip(db, userId, id)
      if (locked.status !== 'in_progress') throw notEditable()

      const old = await repo.findStopsForReplace(db, id)
      // A stop keeps its arrival time only if it is still the same place in the same position.
      const keep = new Map<number, string>()
      route.stops.forEach((s, i) => {
        const kind = i === route.stops.length - 1 ? 'destination' : 'stop'
        const prev = old.find((o) => o.position === i)
        if (prev?.arrived_at && prev.label === s.label && prev.kind === kind) keep.set(i, prev.arrived_at)
      })

      // Keep a custom name; follow the destination if the name was just the old destination.
      const oldDestination = old.find((o) => o.kind === 'destination')?.label
      const name = body.name ?? (locked.name === oldDestination ? body.to.label : locked.name)

      await repo.updateRoute(db, { id, userId, name, arriveBy: body.arriveBy ?? null, route, gps: body.from.gps })
      await repo.deleteStops(db, id)
      await repo.insertStops(db, id, route, keep)
    })
    return getTripDetail(userId, id)
  }

  async function patchTrip(userId: string, id: string, body: z.infer<typeof patchTripBody>) {
    await repo.transaction(async (db) => {
      const locked = await lockTrip(db, userId, id)
      if (body.status && body.status !== locked.status && locked.status !== 'in_progress') {
        throw new AppError(409, 'TRIP_FINISHED', `Trip is already ${locked.status}`)
      }
      const finishing = body.status && body.status !== 'in_progress' && locked.status === 'in_progress'
      await repo.patchTrip(db, { id, userId, name: body.name ?? null, status: body.status ?? null, finishing: !!finishing })
    })
    return getTripDetail(userId, id)
  }

  async function markArrived(userId: string, id: string, stopId: string) {
    await repo.transaction(async (db) => {
      const trip = await lockTrip(db, userId, id)
      const stop = await repo.lockStop(db, stopId, id)
      if (!stop) throw notFound('Stop')
      if (stop.arrived_at) return // already arrived: keep the first time
      if (trip.status !== 'in_progress') throw notEditable()
      await repo.markStopArrived(db, stopId)
    })
    return getTripDetail(userId, id)
  }

  async function softDeleteTrip(userId: string, id: string) {
    if (!(await repo.softDelete(id, userId))) throw notFound('Trip')
  }

  async function restoreTrip(userId: string, id: string) {
    if (!(await repo.restore(id, userId))) throw notFound('Trip')
    return getTripDetail(userId, id)
  }

  return { getTripDetail, listTrips, createTrip, replaceTrip, patchTrip, markArrived, softDeleteTrip, restoreTrip }
}
export type TripsService = ReturnType<typeof createTripsService>
