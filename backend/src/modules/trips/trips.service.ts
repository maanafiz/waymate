import type { Executor } from '../../core/db/kysely.js'
import { AppError, notFound } from '../../core/errors.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import type { Place, TripRequest } from '../../shared/schemas.js'
import { decodeCursor, encodeCursor, toTripDetail, toTripListItem } from './trips.mapper.js'
import type { LegRecord, NewTrip, StopRecord, TripRecord, TripsRepository } from './trips.repository.js'
import type { CreateTripBody, PatchTripBody, ReplaceTripBody, TripDetail, TripList } from './trips.schemas.js'

const notEditable = () => new AppError(409, 'TRIP_NOT_EDITABLE', 'Only trips that are in progress can be edited')

/** Is a stored trip the same request as this body? Spots a clientRequestId reused with a different trip. */
function samePlaces(trip: TripRecord, stops: StopRecord[], req: TripRequest) {
  const places = [...req.stops, req.to]
  const same = (a: { label: string | null; lat: number | null; lng: number | null }, b: Place) =>
    a.label === b.label && a.lat === b.lat && a.lng === b.lng
  return (
    same(trip.origin, req.from) &&
    trip.origin.gps === req.from.gps &&
    stops.length === places.length &&
    stops.every((s, i) => same(s, places[i]) && s.plannedMinutes === (req.stops[i]?.minutes ?? null)) &&
    (trip.arriveBy ?? null) === (req.arriveBy ?? null)
  )
}

/** Today's date and the time now, both in UTC, from one instant. Used only when the client sends neither. */
const utcDateAndTime = (d: Date) => {
  const iso = d.toISOString()
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}

export type TripsServiceDeps = {
  repo: TripsRepository
  routeProvider: RouteProvider
  /** The clock, injectable for tests. */
  now?: () => Date
}

/** The trip rules: ownership, idempotent create, what can change when. All SQL is in the repository. */
export function createTripsService({ repo, routeProvider, now = () => new Date() }: TripsServiceDeps) {
  async function getTripDetail(userId: string, id: string, { includeDeleted = false } = {}): Promise<TripDetail> {
    const trip = await repo.findTrip(userId, id, { includeDeleted })
    if (!trip) throw notFound('Trip')
    return toTripDetail(trip, await repo.findStops(userId, id))
  }

  async function listTrips(userId: string, limit: number, cursor?: string, includeLegs = false): Promise<TripList> {
    const after = cursor === undefined ? null : decodeCursor(cursor)
    const [rows, total] = await Promise.all([
      repo.listTrips(userId, { after, take: limit + 1, withPath: includeLegs }),
      repo.countActive(userId),
    ])
    const page = rows.slice(0, limit)
    const legsByTrip = new Map<string, LegRecord[]>()
    if (includeLegs && page.length > 0) {
      for (const leg of await repo.findLegs(userId, page.map((t) => t.id))) {
        legsByTrip.set(leg.tripId, [...(legsByTrip.get(leg.tripId) ?? []), leg])
      }
    }
    const last = page.at(-1)
    return {
      trips: page.map((t) => toTripListItem(t, includeLegs ? (legsByTrip.get(t.id) ?? []) : null)),
      total,
      nextCursor: rows.length > limit && last ? encodeCursor(last) : null,
    }
  }

  async function replay(userId: string, id: string, body: CreateTripBody) {
    const trip = await repo.findTrip(userId, id, { includeDeleted: true })
    if (!trip) throw notFound('Trip')
    const stops = await repo.findStops(userId, id)
    if (!samePlaces(trip, stops, body)) {
      throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'clientRequestId was already used with a different trip')
    }
    return { trip: toTripDetail(trip, stops), created: false }
  }

  /**
   * Routes the body and saves it as a started trip, through `write` (a new row, or a draft turned into this trip).
   * Idempotent on clientRequestId: a retry returns the first trip; the same id with a different body is a 409.
   */
  async function saveStarted(
    userId: string,
    body: CreateTripBody,
    signal: AbortSignal | undefined,
    write: (tx: Executor, trip: NewTrip) => Promise<string | null>,
    missing: () => AppError,
  ) {
    const existing = await repo.findIdByClientRequest(userId, body.clientRequestId)
    if (existing) return replay(userId, existing, body)

    // Computed outside the transaction: no row lock is held while the provider answers.
    const route = await routeProvider.computeRoute(body, signal)
    const clock = utcDateAndTime(now())

    const id = await repo.transaction(async (tx) => {
      const tripId = await write(tx, {
        userId,
        clientRequestId: body.clientRequestId,
        name: body.name ?? body.to.label,
        date: body.date ?? clock.date,
        departedAt: body.departedAt ?? clock.time,
        arriveBy: body.arriveBy ?? null,
        route,
        gps: body.from.gps,
      })
      if (tripId === null) return null // a parallel retry won the race, or there is nothing to write to
      await repo.insertStops(tx, tripId, route, { plannedMinutes: body.stops.map((s) => s.minutes) })
      return tripId
    })

    if (id === null) {
      const winner = await repo.findIdByClientRequest(userId, body.clientRequestId)
      if (!winner) throw missing()
      return replay(userId, winner, body)
    }
    return { trip: await getTripDetail(userId, id), created: true }
  }

  const createTrip = (userId: string, body: CreateTripBody, signal?: AbortSignal) =>
    saveStarted(userId, body, signal, (tx, trip) => repo.insertTrip(tx, trip), () =>
      new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Another request with this clientRequestId failed; retry'),
    )

  /** Starts the trip Mate planned: the draft `id` becomes this trip, so it is never saved twice. */
  const startDraft = (userId: string, id: string, body: CreateTripBody, signal?: AbortSignal) =>
    saveStarted(userId, body, signal, (tx, trip) => repo.promoteDraft(tx, id, trip), () => notFound('Trip draft'))

  async function lockLiveTrip(tx: Executor, userId: string, id: string) {
    const trip = await repo.lockTrip(tx, userId, id)
    if (!trip) throw notFound('Trip')
    return trip
  }

  async function replaceTrip(userId: string, id: string, body: ReplaceTripBody, signal?: AbortSignal) {
    // Cheap early check, so we don't pay for a route on a trip that can't change.
    const status = await repo.findStatus(userId, id)
    if (!status) throw notFound('Trip')
    if (status !== 'in_progress') throw notEditable()

    const route = await routeProvider.computeRoute(body, signal)

    await repo.transaction(async (tx) => {
      const locked = await lockLiveTrip(tx, userId, id)
      if (locked.status !== 'in_progress') throw notEditable()

      const old = await repo.findStopsForReplace(tx, id)
      // A stop keeps its arrival time only if it is still the same place in the same position.
      const keep = new Map<number, Date>()
      route.stops.forEach((s, i) => {
        const kind = i === route.stops.length - 1 ? 'destination' : 'stop'
        const prev = old.find((o) => o.position === i)
        if (prev?.arrivedAt && prev.label === s.label && prev.kind === kind) keep.set(i, prev.arrivedAt)
      })

      // Keep a custom name; follow the destination if the name was just the old destination.
      const oldDestination = old.find((o) => o.kind === 'destination')?.label
      const name = body.name ?? (locked.name === oldDestination ? body.to.label : locked.name)

      await repo.updateRoute(tx, { id, userId, name, arriveBy: body.arriveBy ?? null, route, gps: body.from.gps })
      await repo.deleteStops(tx, id)
      await repo.insertStops(tx, id, route, { keep, plannedMinutes: body.stops.map((s) => s.minutes) })
    })
    return getTripDetail(userId, id)
  }

  async function patchTrip(userId: string, id: string, body: PatchTripBody) {
    await repo.transaction(async (tx) => {
      const locked = await lockLiveTrip(tx, userId, id)
      if (body.status && body.status !== locked.status && locked.status !== 'in_progress') {
        throw new AppError(409, 'TRIP_FINISHED', `Trip is already ${locked.status}`)
      }
      const finishing = !!body.status && body.status !== 'in_progress' && locked.status === 'in_progress'
      await repo.patchTrip(tx, { id, userId, name: body.name, status: body.status, finishing })
    })
    return getTripDetail(userId, id)
  }

  async function markArrived(userId: string, id: string, stopId: string) {
    await repo.transaction(async (tx) => {
      const trip = await lockLiveTrip(tx, userId, id)
      const stop = await repo.lockStop(tx, id, stopId)
      if (!stop) throw notFound('Stop')
      if (stop.arrivedAt) return // already arrived: keep the first time
      if (trip.status !== 'in_progress') throw notEditable()
      await repo.markStopArrived(tx, stopId)
    })
    return getTripDetail(userId, id)
  }

  async function softDeleteTrip(userId: string, id: string) {
    if (!(await repo.softDelete(userId, id))) throw notFound('Trip')
  }

  async function restoreTrip(userId: string, id: string) {
    if (!(await repo.restore(userId, id))) throw notFound('Trip')
    return getTripDetail(userId, id)
  }

  return { getTripDetail, listTrips, createTrip, startDraft, replaceTrip, patchTrip, markArrived, softDeleteTrip, restoreTrip }
}
export type TripsService = ReturnType<typeof createTripsService>
