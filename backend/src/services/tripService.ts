import type { PoolClient } from 'pg'
import { AppError, notFound } from '../errors.js'
import { type Db, inTransaction, pool } from '../db/pool.js'
import { decodePath, encodePath, type LatLng } from '../lib/polyline.js'
import type { CreateTripBody, ReplaceTripBody, TripDetail, TripSummary } from '../schemas/trip.js'
import type { Place, TripRequest } from '../schemas/common.js'
import type { ComputedRoute, RouteProvider } from '../providers/routeProvider.js'
import type { z } from 'zod'
import type { patchTripBody } from '../schemas/trip.js'

type Row = Record<string, any>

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

const SUMMARY_SELECT = `
  SELECT t.id, t.name, t.trip_date, t.departed_at, t.total_km, t.total_minutes,
         t.origin_label, t.status, d.label AS to_label
  FROM trips t
  JOIN trip_stops d ON d.trip_id = t.id AND d.kind = 'destination'`

export async function getTripDetail(
  db: Db,
  userId: string,
  id: string,
  { includeDeleted = false } = {},
): Promise<TripDetail> {
  const { rows } = await db.query(
    `${SUMMARY_SELECT}
     WHERE t.id = $1 AND t.user_id = $2 ${includeDeleted ? '' : 'AND t.deleted_at IS NULL'}`,
    [id, userId],
  )
  if (!rows[0]) throw notFound()
  const [extra, stops] = await Promise.all([
    db.query(
      `SELECT arrive_by, origin_lat, origin_lng, origin_gps, path_encoded, route_source, ended_at, created_at
       FROM trips WHERE id = $1`,
      [id],
    ),
    db.query(`SELECT * FROM trip_stops WHERE trip_id = $1 ORDER BY position`, [id]),
  ])
  const t = extra.rows[0]
  return {
    ...summaryFrom(rows[0]),
    arriveBy: t.arrive_by ? String(t.arrive_by) : null,
    origin: { label: rows[0].origin_label, lat: t.origin_lat, lng: t.origin_lng, gps: t.origin_gps },
    legs: stops.rows.map((s) => ({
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

// ---------- history ----------

/** Keep about 30 evenly spaced points of a path (always the first and the last). */
function thumbnail(path: LatLng[], max = 30): LatLng[] {
  if (path.length <= max) return path
  return Array.from({ length: max }, (_, i) => path[Math.round((i * (path.length - 1)) / (max - 1))])
}

export async function listTrips(userId: string, limit: number, cursor?: string, includeLegs = false) {
  let after: [string, string, string] | null = null
  if (cursor) {
    try {
      after = JSON.parse(Buffer.from(cursor, 'base64url').toString())
      if (!Array.isArray(after) || after.length !== 3) throw new Error()
    } catch {
      throw new AppError(400, 'BAD_CURSOR', 'Invalid cursor')
    }
  }
  const { rows } = await pool.query(
    `${SUMMARY_SELECT}
     WHERE t.user_id = $1 AND t.deleted_at IS NULL
       AND ($2::date IS NULL OR (t.trip_date, t.departed_at, t.id) < ($2::date, $3::time, $4::uuid))
     ORDER BY t.trip_date DESC, t.departed_at DESC, t.id DESC
     LIMIT $5`,
    [userId, after?.[0] ?? null, after?.[1] ?? null, after?.[2] ?? null, limit + 1],
  )
  const page = rows.slice(0, limit)
  const last = page.at(-1)
  const { rows: count } = await pool.query(
    `SELECT count(*)::int AS n FROM trips WHERE user_id = $1 AND deleted_at IS NULL`,
    [userId],
  )
  const extras = new Map<string, Row>()
  const legsByTrip = new Map<string, Row[]>()
  if (includeLegs && page.length > 0) {
    const ids = page.map((r) => r.id)
    const [origins, stops] = await Promise.all([
      pool.query(`SELECT id, origin_lat, origin_lng, origin_gps, path_encoded FROM trips WHERE id = ANY($1::uuid[])`, [ids]),
      pool.query(
        `SELECT id, trip_id, label, kind, lat, lng, leg_km, leg_minutes, arrived_at
         FROM trip_stops WHERE trip_id = ANY($1::uuid[]) ORDER BY trip_id, position`,
        [ids],
      ),
    ])
    origins.rows.forEach((o) => extras.set(o.id, o))
    stops.rows.forEach((s) => legsByTrip.set(s.trip_id, [...(legsByTrip.get(s.trip_id) ?? []), s]))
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
    total: count[0].n as number,
    nextCursor:
      rows.length > limit && last
        ? Buffer.from(JSON.stringify([last.trip_date, last.departed_at, last.id])).toString('base64url')
        : null,
  }
}

// ---------- writes ----------

async function insertStops(db: Db, tripId: string, route: ComputedRoute, keep = new Map<number, string>()) {
  for (const [i, s] of route.stops.entries()) {
    await db.query(
      `INSERT INTO trip_stops (trip_id, position, kind, label, lat, lng, leg_km, leg_minutes, steps, arrived_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        tripId,
        i,
        i === route.stops.length - 1 ? 'destination' : 'stop',
        s.label,
        s.lat,
        s.lng,
        s.legKm,
        s.legMinutes,
        JSON.stringify(s.steps),
        keep.get(i) ?? null,
      ],
    )
  }
}

const routeColumns = (route: ComputedRoute, gps: boolean) => [
  route.origin.label,
  route.origin.lat,
  route.origin.lng,
  gps,
  route.totalKm,
  route.totalMinutes,
  encodePath(route.path),
  route.source,
]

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

async function replay(userId: string, id: string, body: CreateTripBody) {
  const trip = await getTripDetail(pool, userId, id, { includeDeleted: true })
  if (!samePlaces(trip, body)) {
    throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'clientRequestId was already used with a different trip')
  }
  return { trip, created: false }
}

export async function createTrip(userId: string, body: CreateTripBody, provider: RouteProvider, signal?: AbortSignal) {
  const existing = await pool.query(
    `SELECT id FROM trips WHERE user_id = $1 AND client_request_id = $2`,
    [userId, body.clientRequestId],
  )
  if (existing.rows[0]) return replay(userId, existing.rows[0].id, body)

  const route = await provider.computeRoute(body, signal)
  const now = new Date()
  const date = body.date ?? now.toISOString().slice(0, 10)
  const departedAt = body.departedAt ?? now.toTimeString().slice(0, 5)

  const id = await inTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO trips (user_id, client_request_id, name, trip_date, departed_at, arrive_by,
                          origin_label, origin_lat, origin_lng, origin_gps, total_km, total_minutes, path_encoded, route_source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (user_id, client_request_id) DO NOTHING
       RETURNING id`,
      [userId, body.clientRequestId, body.name ?? body.to.label, date, departedAt, body.arriveBy ?? null, ...routeColumns(route, body.from.gps)],
    )
    if (!rows[0]) return null // a parallel retry won the race
    await insertStops(db, rows[0].id, route)
    return rows[0].id as string
  })

  if (id === null) {
    const { rows } = await pool.query(
      `SELECT id FROM trips WHERE user_id = $1 AND client_request_id = $2`,
      [userId, body.clientRequestId],
    )
    return replay(userId, rows[0].id, body)
  }
  return { trip: await getTripDetail(pool, userId, id), created: true }
}

async function lockTrip(db: PoolClient, userId: string, id: string) {
  const { rows } = await db.query(
    `SELECT id, name, status FROM trips WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL FOR UPDATE`,
    [id, userId],
  )
  if (!rows[0]) throw notFound()
  return rows[0] as { id: string; name: string; status: string }
}

const notEditable = () =>
  new AppError(409, 'TRIP_NOT_EDITABLE', 'Only trips that are in progress can be edited')

export async function replaceTrip(userId: string, id: string, body: ReplaceTripBody, provider: RouteProvider, signal?: AbortSignal) {
  // Cheap early check so we don't compute a route for a trip that can't change.
  const current = await getTripDetail(pool, userId, id)
  if (current.status !== 'in_progress') throw notEditable()

  const route = await provider.computeRoute(body, signal)

  await inTransaction(async (db) => {
    const locked = await lockTrip(db, userId, id)
    if (locked.status !== 'in_progress') throw notEditable()

    const { rows: old } = await db.query(
      `SELECT position, kind, label, arrived_at FROM trip_stops WHERE trip_id = $1`,
      [id],
    )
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

    await db.query(
      `UPDATE trips SET name = $3, arrive_by = $4, origin_label = $5, origin_lat = $6, origin_lng = $7,
         origin_gps = $8, total_km = $9, total_minutes = $10, path_encoded = $11, route_source = $12, updated_at = now()
       WHERE id = $1 AND user_id = $2`,
      [id, userId, name, body.arriveBy ?? null, ...routeColumns(route, body.from.gps)],
    )
    await db.query(`DELETE FROM trip_stops WHERE trip_id = $1`, [id])
    await insertStops(db, id, route, keep)
  })
  return getTripDetail(pool, userId, id)
}

export async function patchTrip(userId: string, id: string, body: z.infer<typeof patchTripBody>) {
  await inTransaction(async (db) => {
    const locked = await lockTrip(db, userId, id)
    if (body.status && body.status !== locked.status && locked.status !== 'in_progress') {
      throw new AppError(409, 'TRIP_FINISHED', `Trip is already ${locked.status}`)
    }
    const finishing = body.status && body.status !== 'in_progress' && locked.status === 'in_progress'
    await db.query(
      `UPDATE trips SET name = COALESCE($3, name), status = COALESCE($4, status),
         ended_at = CASE WHEN $5 THEN now() ELSE ended_at END, updated_at = now()
       WHERE id = $1 AND user_id = $2`,
      [id, userId, body.name ?? null, body.status ?? null, !!finishing],
    )
  })
  return getTripDetail(pool, userId, id)
}

export async function markArrived(userId: string, id: string, stopId: string) {
  await inTransaction(async (db) => {
    const trip = await lockTrip(db, userId, id)
    const { rows } = await db.query(
      `SELECT arrived_at FROM trip_stops WHERE id = $1 AND trip_id = $2 FOR UPDATE`,
      [stopId, id],
    )
    if (!rows[0]) throw notFound('Stop')
    if (rows[0].arrived_at) return // already arrived: keep the first time
    if (trip.status !== 'in_progress') throw notEditable()
    await db.query(`UPDATE trip_stops SET arrived_at = now() WHERE id = $1`, [stopId])
  })
  return getTripDetail(pool, userId, id)
}

export async function softDeleteTrip(userId: string, id: string) {
  const { rowCount } = await pool.query(
    `UPDATE trips SET deleted_at = COALESCE(deleted_at, now()), updated_at = now()
     WHERE id = $1 AND user_id = $2`,
    [id, userId],
  )
  if (!rowCount) throw notFound()
}

export async function restoreTrip(userId: string, id: string) {
  const { rowCount } = await pool.query(
    `UPDATE trips SET deleted_at = NULL, updated_at = now() WHERE id = $1 AND user_id = $2`,
    [id, userId],
  )
  if (!rowCount) throw notFound()
  return getTripDetail(pool, userId, id)
}
