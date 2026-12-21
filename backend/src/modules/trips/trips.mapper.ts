import { AppError } from '../../core/errors.js'
import type { LatLng } from '../../core/lib/geo.js'
import type { LegRecord, StopRecord, TripListRecord, TripRecord, TripSummaryRecord } from './trips.repository.js'
import { cursorKey, type CursorKey, type TripDetail, type TripListItem, type TripSummary } from './trips.schemas.js'

// Domain records -> API shapes. No database and no rules here.

const iso = (d: Date | null) => (d ? d.toISOString() : null)

export const toTripSummary = (t: TripSummaryRecord): TripSummary => ({
  id: t.id,
  name: t.name,
  date: t.date,
  departedAt: t.departedAt,
  km: t.km,
  minutes: t.minutes,
  from: t.origin.label,
  to: t.to,
  status: t.status,
})

const toLeg = (s: Omit<StopRecord, 'steps'>) => ({
  id: s.id,
  label: s.label,
  kind: s.kind,
  distanceKm: s.legKm,
  minutes: s.legMinutes,
  stop: { label: s.label, lat: s.lat, lng: s.lng },
  arrivedAt: iso(s.arrivedAt),
})

export const toTripDetail = (t: TripRecord, stops: StopRecord[]): TripDetail => ({
  ...toTripSummary(t),
  arriveBy: t.arriveBy,
  origin: t.origin,
  legs: stops.map((s) => ({ ...toLeg(s), steps: s.steps })),
  path: t.path,
  routeSource: t.routeSource,
  endedAt: iso(t.endedAt),
  createdAt: t.createdAt.toISOString(),
})

/** A list entry; with `legs` (include=legs) it also carries the origin, the legs and a thumbnail path. */
export function toTripListItem(t: TripListRecord, legs: LegRecord[] | null): TripListItem {
  const summary = toTripSummary(t)
  if (!legs) return summary
  return { ...summary, origin: t.origin, thumb: thumbnail(t.path ?? []), legs: legs.map(toLeg) }
}

/** Keep about 30 evenly spaced points of a path (always the first and the last). */
export function thumbnail(path: LatLng[], max = 30): LatLng[] {
  if (path.length <= max) return path
  return Array.from({ length: max }, (_, i) => path[Math.round((i * (path.length - 1)) / (max - 1))])
}

// ---------- list cursors: the last trip's keyset, as opaque base64url JSON ----------

export const encodeCursor = (t: Pick<TripSummaryRecord, 'date' | 'departedAt' | 'id'>): string =>
  Buffer.from(JSON.stringify([t.date, t.departedAt, t.id])).toString('base64url')

/** Throws 400 BAD_CURSOR for anything that is not a cursor we made, before it can reach SQL. */
export function decodeCursor(cursor: string): CursorKey {
  let raw: unknown
  try {
    raw = JSON.parse(Buffer.from(cursor, 'base64url').toString())
  } catch {
    raw = undefined
  }
  const parsed = cursorKey.safeParse(raw)
  if (!parsed.success) throw new AppError(400, 'BAD_CURSOR', 'Invalid cursor')
  return parsed.data
}
