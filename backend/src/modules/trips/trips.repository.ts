import { sql } from 'kysely'
import type { Database, Executor } from '../../core/db/kysely.js'
import type { LatLng } from '../../shared/geo.js'
import { decodePath, encodePath } from '../../shared/polyline.js'
import type { ComputedRoute } from '../../providers/routeProvider.js'
import type { RouteStep } from '../../shared/schemas.js'
import type { CursorKey, StopKind, TripStatus } from './trips.schemas.js'

// ---------- what the repository returns: typed records, never raw rows ----------

export interface TripOrigin {
  label: string | null
  lat: number | null
  lng: number | null
  gps: boolean
}

export interface TripSummaryRecord {
  id: string
  name: string
  date: string
  departedAt: string
  km: number
  minutes: number
  status: TripStatus
  origin: TripOrigin
  /** The destination stop's label. */
  to: string
}

export interface TripRecord extends TripSummaryRecord {
  arriveBy: string | null
  path: LatLng[]
  routeSource: string
  endedAt: Date | null
  createdAt: Date
}

/** A list entry. `path` is only loaded when asked for, because it is the heaviest column. */
export interface TripListRecord extends TripSummaryRecord {
  path: LatLng[] | null
}

export interface StopRecord {
  id: string
  position: number
  kind: StopKind
  label: string
  lat: number
  lng: number
  legKm: number
  legMinutes: number
  steps: RouteStep[]
  arrivedAt: Date | null
  /** How long the person plans to stay; null when not given, always null for the destination. */
  plannedMinutes: number | null
}

/** A stop as History lists it: no turn-by-turn steps. */
export type LegRecord = Omit<StopRecord, 'steps'> & { tripId: string }

export interface StopExtras {
  keep?: Map<number, Date>
  plannedMinutes?: readonly (number | undefined)[]
}

export interface LockedTrip {
  id: string
  name: string
  status: TripStatus
}

export interface StopForReplace {
  position: number
  kind: StopKind
  label: string
  arrivedAt: Date | null
}

export interface NewTrip {
  userId: string
  clientRequestId: string
  name: string
  date: string
  departedAt: string
  arriveBy: string | null
  route: ComputedRoute
  gps: boolean
}

export interface RouteUpdate {
  id: string
  userId: string
  name: string
  arriveBy: string | null
  route: ComputedRoute
  gps: boolean
}

export interface TripPatch {
  id: string
  userId: string
  name?: string
  status?: TripStatus
  /** Stamp ended_at now: the trip is leaving in_progress. */
  finishing: boolean
}

/**
 * Every query for trips and their stops. No rules here: the service decides what is allowed.
 * Every read is scoped to the user, even where the service has already checked ownership.
 * Write methods take an Executor so the service can run several of them in one transaction.
 */
export interface TripsRepository {
  transaction<T>(fn: (tx: Executor) => Promise<T>): Promise<T>

  findTrip(userId: string, id: string, opts?: { includeDeleted?: boolean }): Promise<TripRecord | undefined>
  findStops(userId: string, tripId: string): Promise<StopRecord[]>
  findStatus(userId: string, id: string): Promise<TripStatus | undefined>
  listTrips(userId: string, opts: { after: CursorKey | null; take: number; withPath: boolean }): Promise<TripListRecord[]>
  countActive(userId: string): Promise<number>
  findLegs(userId: string, tripIds: string[]): Promise<LegRecord[]>
  findIdByClientRequest(userId: string, clientRequestId: string): Promise<string | undefined>

  /** Null when a parallel request with the same clientRequestId got there first. */
  insertTrip(tx: Executor, trip: NewTrip): Promise<string | null>
  /**
   * Every stop of the route in order; the last is the destination. `keep` carries arrival times by position,
   * `plannedMinutes` the planned stay per stop position (the destination's is ignored).
   */
  insertStops(tx: Executor, tripId: string, route: ComputedRoute, opts?: StopExtras): Promise<void>
  /** Locks a live trip row for this transaction. Undefined when missing, deleted or not the user's. */
  lockTrip(tx: Executor, userId: string, id: string): Promise<LockedTrip | undefined>
  findStopsForReplace(tx: Executor, tripId: string): Promise<StopForReplace[]>
  updateRoute(tx: Executor, update: RouteUpdate): Promise<void>
  deleteStops(tx: Executor, tripId: string): Promise<void>
  patchTrip(tx: Executor, patch: TripPatch): Promise<void>
  lockStop(tx: Executor, tripId: string, stopId: string): Promise<{ arrivedAt: Date | null } | undefined>
  markStopArrived(tx: Executor, stopId: string): Promise<void>

  /** Soft delete; keeps the first deletion time. False when no trip of this user matched. */
  softDelete(userId: string, id: string): Promise<boolean>
  restore(userId: string, id: string): Promise<boolean>
}

const routeColumns = (route: ComputedRoute, gps: boolean) => ({
  originLabel: route.origin.label,
  originLat: route.origin.lat,
  originLng: route.origin.lng,
  originGps: gps,
  totalKm: route.totalKm,
  totalMinutes: route.totalMinutes,
  pathEncoded: encodePath(route.path),
  routeSource: route.source,
})

type SummaryRow = {
  id: string
  name: string
  tripDate: string
  departedAt: string
  totalKm: number
  totalMinutes: number
  status: TripStatus
  originLabel: string | null
  originLat: number | null
  originLng: number | null
  originGps: boolean
  toLabel: string
}

const toSummary = (r: SummaryRow): TripSummaryRecord => ({
  id: r.id,
  name: r.name,
  date: r.tripDate,
  departedAt: r.departedAt,
  km: r.totalKm,
  minutes: r.totalMinutes,
  status: r.status,
  origin: { label: r.originLabel, lat: r.originLat, lng: r.originLng, gps: r.originGps },
  to: r.toLabel,
})

export function createTripsRepository(db: Database): TripsRepository {
  /** Trips joined to their destination stop, with the summary columns. */
  const summaries = () =>
    db
      .selectFrom('trips as t')
      .innerJoin('tripStops as d', (j) => j.onRef('d.tripId', '=', 't.id').on('d.kind', '=', 'destination'))
      .select([
        't.id',
        't.name',
        't.tripDate',
        't.departedAt',
        't.totalKm',
        't.totalMinutes',
        't.status',
        't.originLabel',
        't.originLat',
        't.originLng',
        't.originGps',
        'd.label as toLabel',
      ])

  return {
    transaction: (fn) => db.transaction().execute(fn),

    // ---------- reads ----------

    async findTrip(userId, id, { includeDeleted = false } = {}) {
      const row = await summaries()
        .select(['t.arriveBy', 't.pathEncoded', 't.routeSource', 't.endedAt', 't.createdAt'])
        .where('t.id', '=', id)
        .where('t.userId', '=', userId)
        .$if(!includeDeleted, (q) => q.where('t.deletedAt', 'is', null))
        .executeTakeFirst()
      if (!row) return undefined
      return {
        ...toSummary(row),
        arriveBy: row.arriveBy,
        path: decodePath(row.pathEncoded),
        routeSource: row.routeSource,
        endedAt: row.endedAt,
        createdAt: row.createdAt,
      }
    },

    findStops: (userId, tripId) =>
      db
        .selectFrom('tripStops as s')
        .innerJoin('trips as t', 't.id', 's.tripId')
        .select([
          's.id',
          's.position',
          's.kind',
          's.label',
          's.lat',
          's.lng',
          's.legKm',
          's.legMinutes',
          's.steps',
          's.arrivedAt',
          's.plannedMinutes',
        ])
        .where('s.tripId', '=', tripId)
        .where('t.userId', '=', userId)
        .orderBy('s.position')
        .execute(),

    async findStatus(userId, id) {
      const row = await db
        .selectFrom('trips')
        .select('status')
        .where('id', '=', id)
        .where('userId', '=', userId)
        .where('deletedAt', 'is', null)
        .executeTakeFirst()
      return row?.status
    },

    /** One page, newest first, after the keyset (date, departure time, id). */
    async listTrips(userId, { after, take, withPath }) {
      const rows = await summaries()
        .$if(withPath, (q) => q.select('t.pathEncoded'))
        .where('t.userId', '=', userId)
        .where('t.deletedAt', 'is', null)
        .$if(after !== null, (q) =>
          q.where((eb) =>
            eb(eb.refTuple('t.tripDate', 't.departedAt', 't.id'), '<', eb.tuple(after![0], after![1], after![2])),
          ),
        )
        .orderBy('t.tripDate', 'desc')
        .orderBy('t.departedAt', 'desc')
        .orderBy('t.id', 'desc')
        .limit(take)
        .execute()
      return rows.map((r) => ({ ...toSummary(r), path: r.pathEncoded === undefined ? null : decodePath(r.pathEncoded) }))
    },

    async countActive(userId) {
      const row = await db
        .selectFrom('trips')
        .select((eb) => eb.fn.countAll<number>().as('n'))
        .where('userId', '=', userId)
        .where('deletedAt', 'is', null)
        .executeTakeFirstOrThrow()
      return Number(row.n)
    },

    async findLegs(userId, tripIds) {
      if (tripIds.length === 0) return []
      return db
        .selectFrom('tripStops as s')
        .innerJoin('trips as t', 't.id', 's.tripId')
        .select([
          's.id',
          's.tripId',
          's.position',
          's.kind',
          's.label',
          's.lat',
          's.lng',
          's.legKm',
          's.legMinutes',
          's.arrivedAt',
          's.plannedMinutes',
        ])
        .where('s.tripId', 'in', tripIds)
        .where('t.userId', '=', userId)
        .orderBy('s.tripId')
        .orderBy('s.position')
        .execute()
    },

    async findIdByClientRequest(userId, clientRequestId) {
      const row = await db
        .selectFrom('trips')
        .select('id')
        .where('userId', '=', userId)
        .where('clientRequestId', '=', clientRequestId)
        .executeTakeFirst()
      return row?.id
    },

    // ---------- writes ----------

    async insertTrip(tx, t) {
      const row = await tx
        .insertInto('trips')
        .values({
          userId: t.userId,
          clientRequestId: t.clientRequestId,
          name: t.name,
          tripDate: t.date,
          departedAt: t.departedAt,
          arriveBy: t.arriveBy,
          ...routeColumns(t.route, t.gps),
        })
        .onConflict((oc) => oc.columns(['userId', 'clientRequestId']).doNothing())
        .returning('id')
        .executeTakeFirst()
      return row?.id ?? null
    },

    async insertStops(tx, tripId, route, { keep = new Map(), plannedMinutes = [] } = {}) {
      const last = route.stops.length - 1
      await tx
        .insertInto('tripStops')
        .values(
          route.stops.map((s, i) => ({
            tripId,
            position: i,
            kind: i === last ? ('destination' as const) : ('stop' as const),
            label: s.label,
            lat: s.lat,
            lng: s.lng,
            legKm: s.legKm,
            legMinutes: s.legMinutes,
            steps: JSON.stringify(s.steps),
            arrivedAt: keep.get(i) ?? null,
            plannedMinutes: i === last ? null : (plannedMinutes[i] ?? null),
          })),
        )
        .execute()
    },

    lockTrip: (tx, userId, id) =>
      tx
        .selectFrom('trips')
        .select(['id', 'name', 'status'])
        .where('id', '=', id)
        .where('userId', '=', userId)
        .where('deletedAt', 'is', null)
        .forUpdate()
        .executeTakeFirst(),

    findStopsForReplace: (tx, tripId) =>
      tx.selectFrom('tripStops').select(['position', 'kind', 'label', 'arrivedAt']).where('tripId', '=', tripId).execute(),

    async updateRoute(tx, t) {
      await tx
        .updateTable('trips')
        .set({ name: t.name, arriveBy: t.arriveBy, ...routeColumns(t.route, t.gps), updatedAt: sql`now()` })
        .where('id', '=', t.id)
        .where('userId', '=', t.userId)
        .execute()
    },

    async deleteStops(tx, tripId) {
      await tx.deleteFrom('tripStops').where('tripId', '=', tripId).execute()
    },

    async patchTrip(tx, p) {
      await tx
        .updateTable('trips')
        .set({
          ...(p.name !== undefined && { name: p.name }),
          ...(p.status !== undefined && { status: p.status }),
          ...(p.finishing && { endedAt: sql`now()` }),
          updatedAt: sql`now()`,
        })
        .where('id', '=', p.id)
        .where('userId', '=', p.userId)
        .execute()
    },

    lockStop: (tx, tripId, stopId) =>
      tx
        .selectFrom('tripStops')
        .select('arrivedAt')
        .where('id', '=', stopId)
        .where('tripId', '=', tripId)
        .forUpdate()
        .executeTakeFirst(),

    async markStopArrived(tx, stopId) {
      await tx.updateTable('tripStops').set({ arrivedAt: sql`now()` }).where('id', '=', stopId).execute()
    },

    async softDelete(userId, id) {
      const res = await db
        .updateTable('trips')
        .set((eb) => ({ deletedAt: eb.fn.coalesce('deletedAt', sql<Date>`now()`), updatedAt: sql`now()` }))
        .where('id', '=', id)
        .where('userId', '=', userId)
        .executeTakeFirst()
      return res.numUpdatedRows > 0n
    },

    async restore(userId, id) {
      const res = await db
        .updateTable('trips')
        .set({ deletedAt: null, updatedAt: sql`now()` })
        .where('id', '=', id)
        .where('userId', '=', userId)
        .executeTakeFirst()
      return res.numUpdatedRows > 0n
    },
  }
}
