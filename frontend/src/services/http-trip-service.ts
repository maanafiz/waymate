import { ApiError, requestJson } from "@/api/client"
import type { Route, RoutePoint } from "@/domain/route"
import { NoRouteError, type RouteLeg, type Trip, type TripRequest } from "@/domain/trip"
import type { SavedTrip, TripService } from "./trip-service"

// What the backend sends (backend/src/modules/*/*.schemas.ts), only the fields used here.
interface ApiLeg {
  id?: string
  label: string
  distanceKm: number
  minutes: number
  stop: RoutePoint
  steps: RouteLeg["steps"]
  /** Saved trips only: the planned stay at this stop, null when not given. */
  plannedMinutes?: number | null
}
interface ApiOrigin {
  label: string | null
  lat: number | null
  lng: number | null
  /** Missing on a preview: the request's own flag applies. */
  gps?: boolean
}
interface ApiPreview {
  /** Always known on a preview: the request's own start. */
  origin: { label: string; lat: number; lng: number }
  legs: ApiLeg[]
  path: Route["path"]
  totalKm: number
  totalMinutes: number
}
interface ApiSummary {
  id: string
  name: string
  date: string
  departedAt: string
  km: number
  minutes: number
  from: string | null
  to: string
}
/** A list item asked with include=legs: origin and legs, but no steps or path. */
interface ApiListItem extends ApiSummary {
  origin?: ApiOrigin
  legs?: Omit<ApiLeg, "steps">[]
  thumb?: Trip["thumb"]
}
interface ApiDetail extends ApiSummary {
  arriveBy: string | null
  origin: ApiOrigin
  legs: (ApiLeg & { id: string })[]
  path: Route["path"]
}

/** Preview and read calls are safe to repeat; so is create, because it carries clientRequestId. */
const SAFE = { retry: true, timeoutMs: 15_000 }
/** Writes that may not be safe to repeat are sent once. */
const ONCE = { timeoutMs: 15_000 }

/** `planned` is the stay at this leg's stop, when known (a saved leg's own value, or the request's for a preview). */
const toLeg = (l: ApiLeg, planned: number | null | undefined = l.plannedMinutes): RouteLeg => ({
  label: l.label,
  distanceKm: l.distanceKm,
  minutes: l.minutes,
  stop: l.stop,
  steps: l.steps,
  ...(planned != null && { plannedMinutes: planned }),
})

const originPoint = (o: ApiOrigin, fallback: RoutePoint): RoutePoint =>
  o.lat !== null && o.lng !== null
    ? { label: o.label ?? fallback.label, lat: o.lat, lng: o.lng, ...((o.gps ?? fallback.gps) && { gps: true }) }
    : fallback

/** A preview knows nothing of stop times: they come from the request. The last leg is the destination. */
const previewLegs = (req: TripRequest, legs: ApiLeg[]) =>
  legs.map((l, i) => toLeg(l, i < legs.length - 1 ? (l.plannedMinutes ?? req.stops[i]?.minutes) : undefined))

function toRoute(id: string, req: TripRequest, legs: ApiLeg[], origin: ApiOrigin, path: Route["path"], totalKm: number, totalMinutes: number): Route {
  const last = legs.at(-1)?.stop
  return {
    id,
    origin: originPoint(origin, req.from),
    destination: last ?? req.to,
    path,
    legs: previewLegs(req, legs),
    totalKm,
    totalMinutes,
    arriveBy: req.arriveBy,
    source: "google",
  }
}

function previewToRoute(req: TripRequest, p: ApiPreview): Route {
  return toRoute(crypto.randomUUID(), req, p.legs, p.origin, p.path, p.totalKm, p.totalMinutes)
}

function detailToRoute(req: TripRequest, d: ApiDetail): Route {
  return toRoute(d.id, req, d.legs, d.origin, d.path, d.km, d.minutes)
}

const saved = (d: ApiDetail): SavedTrip => ({ id: d.id, legIds: d.legs.map((l) => l.id) })

/** A trip with no origin has from = null. One that started from GPS carries `gps`, and its label is the address. */
function tripFrom(o: ApiOrigin, label: string | null): RoutePoint | null {
  if (o.lat === null || o.lng === null || !o.label) return null
  return { label: label ?? o.label, lat: o.lat, lng: o.lng, ...(o.gps && { gps: true }) }
}

/** A list item becomes a trip with its legs (no steps), enough to draw, open and repeat it. */
function listItemToTrip(s: ApiListItem): Trip {
  return {
    id: s.id,
    name: s.name,
    date: s.date,
    km: s.km,
    from: s.origin ? tripFrom(s.origin, s.from) : null,
    to: s.to,
    legs: (s.legs ?? []).map((l) => toLeg({ ...l, steps: [] })),
    departedAt: s.departedAt,
    thumb: s.thumb,
  }
}

/** Route calls turn "no route" into the error the UI already handles. */
async function preview(req: TripRequest): Promise<ApiPreview> {
  try {
    return await requestJson<ApiPreview>("POST", "/api/routes/preview", req, SAFE)
  } catch (e) {
    if (e instanceof ApiError && e.code === "NO_ROUTE") throw new NoRouteError()
    throw e
  }
}


export const httpTripService: TripService = {
  async findRoute(req) {
    const p = await preview(req)
    return { legs: previewLegs(req, p.legs), totalMinutes: p.totalMinutes }
  },

  async getDrivingRoute(req) {
    return previewToRoute(req, await preview(req))
  },

  async listTrips({ cursor, limit }) {
    const query = new URLSearchParams({ limit: String(limit), include: "legs" })
    if (cursor) query.set("cursor", cursor)
    const page = await requestJson<{ trips: ApiListItem[]; nextCursor: string | null }>("GET", `/api/trips?${query}`, undefined, SAFE)
    return { trips: page.trips.map(listItemToTrip), nextCursor: page.nextCursor }
  },

  async startTrip({ clientRequestId, tripId, request, name, date, departedAt }) {
    const path = tripId ? `/api/trips/${tripId}/start` : "/api/trips"
    const d = await requestJson<ApiDetail>("POST", path, { ...request, clientRequestId, name, date, departedAt }, SAFE)
    return saved(d)
  },

  async markArrived(tripId, legId) {
    await requestJson("POST", `/api/trips/${tripId}/stops/${legId}/arrive`, undefined, ONCE)
  },

  async endTrip(tripId, status) {
    await requestJson("PATCH", `/api/trips/${tripId}`, { status }, SAFE)
  },

  async rerouteTrip(tripId, req) {
    const d = await requestJson<ApiDetail>("PUT", `/api/trips/${tripId}`, req, SAFE)
    return { route: detailToRoute(req, d), trip: saved(d) }
  },

  async deleteTrip(id) {
    await requestJson("DELETE", `/api/trips/${id}`, undefined, SAFE)
  },

  async deleteMyData() {
    await requestJson("DELETE", "/api/me/data", undefined, SAFE)
  },

  async restoreTrip(id) {
    await requestJson("POST", `/api/trips/${id}/restore`, undefined, ONCE)
  },
}
