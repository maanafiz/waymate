import type { PoolClient } from 'pg'
import { encodePath } from '../../core/lib/polyline.js'
import { type Db, inTransaction, type Pool } from '../../core/db/pool.js'
import type { ComputedRoute } from '../../providers/routeProvider.js'

/** A raw database row. The service turns rows into API shapes. */
export type Row = Record<string, any>

const SUMMARY_SELECT = `
  SELECT t.id, t.name, t.trip_date, t.departed_at, t.total_km, t.total_minutes,
         t.origin_label, t.status, d.label AS to_label
  FROM trips t
  JOIN trip_stops d ON d.trip_id = t.id AND d.kind = 'destination'`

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

/**
 * Every SQL statement for trips and their stops. No rules here: callers decide what is allowed.
 * Methods that take `db` run on whatever they are given, so the service can put them in one transaction.
 */
export function createTripsRepository(pool: Pool) {
  return {
    /** Run `fn` in one transaction on a dedicated connection. */
    transaction: <T>(fn: (db: PoolClient) => Promise<T>) => inTransaction(pool, fn),

    // ---------- reads ----------

    async findSummary(id: string, userId: string, includeDeleted: boolean): Promise<Row | undefined> {
      const { rows } = await pool.query(
        `${SUMMARY_SELECT}
     WHERE t.id = $1 AND t.user_id = $2 ${includeDeleted ? '' : 'AND t.deleted_at IS NULL'}`,
        [id, userId],
      )
      return rows[0]
    },

    async findDetailColumns(id: string): Promise<Row> {
      const { rows } = await pool.query(
        `SELECT arrive_by, origin_lat, origin_lng, origin_gps, path_encoded, route_source, ended_at, created_at
       FROM trips WHERE id = $1`,
        [id],
      )
      return rows[0]
    },

    async findStops(id: string): Promise<Row[]> {
      const { rows } = await pool.query(`SELECT * FROM trip_stops WHERE trip_id = $1 ORDER BY position`, [id])
      return rows
    },

    /** One page of summaries, newest first, after the keyset `after` (date, time, id). */
    async listSummaries(userId: string, after: [string, string, string] | null, take: number): Promise<Row[]> {
      const { rows } = await pool.query(
        `${SUMMARY_SELECT}
     WHERE t.user_id = $1 AND t.deleted_at IS NULL
       AND ($2::date IS NULL OR (t.trip_date, t.departed_at, t.id) < ($2::date, $3::time, $4::uuid))
     ORDER BY t.trip_date DESC, t.departed_at DESC, t.id DESC
     LIMIT $5`,
        [userId, after?.[0] ?? null, after?.[1] ?? null, after?.[2] ?? null, take],
      )
      return rows
    },

    async countActive(userId: string): Promise<number> {
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM trips WHERE user_id = $1 AND deleted_at IS NULL`,
        [userId],
      )
      return rows[0].n as number
    },

    async findOrigins(ids: string[]): Promise<Row[]> {
      const { rows } = await pool.query(`SELECT id, origin_lat, origin_lng, origin_gps, path_encoded FROM trips WHERE id = ANY($1::uuid[])`, [ids])
      return rows
    },

    async findLegs(ids: string[]): Promise<Row[]> {
      const { rows } = await pool.query(
        `SELECT id, trip_id, label, kind, lat, lng, leg_km, leg_minutes, arrived_at
         FROM trip_stops WHERE trip_id = ANY($1::uuid[]) ORDER BY trip_id, position`,
        [ids],
      )
      return rows
    },

    async findIdByClientRequest(userId: string, clientRequestId: string): Promise<string | undefined> {
      const { rows } = await pool.query(
        `SELECT id FROM trips WHERE user_id = $1 AND client_request_id = $2`,
        [userId, clientRequestId],
      )
      return rows[0]?.id
    },

    // ---------- writes (pass the transaction's db) ----------

    /** Insert a trip. Null when a parallel request with the same clientRequestId got there first. */
    async insertTrip(
      db: Db,
      t: { userId: string; clientRequestId: string; name: string; date: string; departedAt: string; arriveBy: string | null; route: ComputedRoute; gps: boolean },
    ): Promise<string | null> {
      const { rows } = await db.query(
        `INSERT INTO trips (user_id, client_request_id, name, trip_date, departed_at, arrive_by,
                          origin_label, origin_lat, origin_lng, origin_gps, total_km, total_minutes, path_encoded, route_source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (user_id, client_request_id) DO NOTHING
       RETURNING id`,
        [t.userId, t.clientRequestId, t.name, t.date, t.departedAt, t.arriveBy, ...routeColumns(t.route, t.gps)],
      )
      return rows[0] ? (rows[0].id as string) : null
    },

    /** Insert every stop of a route in order; the last is the destination. `keep` carries arrival times by position. */
    async insertStops(db: Db, tripId: string, route: ComputedRoute, keep = new Map<number, string>()) {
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
    },

    /** Lock a live trip row for this transaction. Undefined when missing, deleted or not the user's. */
    async lockTrip(db: Db, id: string, userId: string): Promise<{ id: string; name: string; status: string } | undefined> {
      const { rows } = await db.query(
        `SELECT id, name, status FROM trips WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL FOR UPDATE`,
        [id, userId],
      )
      return rows[0]
    },

    async findStopsForReplace(db: Db, id: string): Promise<Row[]> {
      const { rows } = await db.query(
        `SELECT position, kind, label, arrived_at FROM trip_stops WHERE trip_id = $1`,
        [id],
      )
      return rows
    },

    async updateRoute(db: Db, t: { id: string; userId: string; name: string; arriveBy: string | null; route: ComputedRoute; gps: boolean }) {
      await db.query(
        `UPDATE trips SET name = $3, arrive_by = $4, origin_label = $5, origin_lat = $6, origin_lng = $7,
         origin_gps = $8, total_km = $9, total_minutes = $10, path_encoded = $11, route_source = $12, updated_at = now()
       WHERE id = $1 AND user_id = $2`,
        [t.id, t.userId, t.name, t.arriveBy, ...routeColumns(t.route, t.gps)],
      )
    },

    async deleteStops(db: Db, id: string) {
      await db.query(`DELETE FROM trip_stops WHERE trip_id = $1`, [id])
    },

    /** Set name and/or status; stamp ended_at when `finishing`. */
    async patchTrip(db: Db, t: { id: string; userId: string; name: string | null; status: string | null; finishing: boolean }) {
      await db.query(
        `UPDATE trips SET name = COALESCE($3, name), status = COALESCE($4, status),
         ended_at = CASE WHEN $5 THEN now() ELSE ended_at END, updated_at = now()
       WHERE id = $1 AND user_id = $2`,
        [t.id, t.userId, t.name, t.status, t.finishing],
      )
    },

    async lockStop(db: Db, stopId: string, tripId: string): Promise<Row | undefined> {
      const { rows } = await db.query(
        `SELECT arrived_at FROM trip_stops WHERE id = $1 AND trip_id = $2 FOR UPDATE`,
        [stopId, tripId],
      )
      return rows[0]
    },

    async markStopArrived(db: Db, stopId: string) {
      await db.query(`UPDATE trip_stops SET arrived_at = now() WHERE id = $1`, [stopId])
    },

    /** Soft delete; keeps the first deletion time. Returns whether a row matched. */
    async softDelete(id: string, userId: string): Promise<boolean> {
      const { rowCount } = await pool.query(
        `UPDATE trips SET deleted_at = COALESCE(deleted_at, now()), updated_at = now()
     WHERE id = $1 AND user_id = $2`,
        [id, userId],
      )
      return !!rowCount
    },

    async restore(id: string, userId: string): Promise<boolean> {
      const { rowCount } = await pool.query(
        `UPDATE trips SET deleted_at = NULL, updated_at = now() WHERE id = $1 AND user_id = $2`,
        [id, userId],
      )
      return !!rowCount
    },
  }
}
export type TripsRepository = ReturnType<typeof createTripsRepository>
