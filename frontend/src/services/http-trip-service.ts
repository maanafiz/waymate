import { ApiError, requestJson } from "@/api/client"
import type { Route, RoutePoint } from "@/domain/route"
import { CURRENT_LOCATION, NoRouteError, type RouteLeg, type Trip, type TripRequest } from "@/domain/trip"
import type { SavedTrip, TripService } from "./trip-service"

// What the backend sends (backend/src/schemas/trip.ts), only the fields used here.
interface ApiLeg {
  id?: string
  label: string
  distanceKm: number
  minutes: number
  stop: RoutePoint
  steps: RouteLeg["steps"]
}
interface ApiOrigin {
  label: string | null
  lat: number | null
  lng: number | null
}
interface ApiPreview {
  origin: ApiOrigin
  legs: ApiLeg[]
  path: Route["path"]
  totalKm: number
  totalMinutes: number
  source: string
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
interface ApiDetail extends ApiSummary {
  arriveBy: string | null
  origin: ApiOrigin
  legs: (ApiLeg & { id: string })[]
  path: Route["path"]
  routeSource: string
}

/** Preview and read calls are safe to repeat; so is create, because it carries clientRequestId. */
const SAFE = { retry: true, timeoutMs: 15_000 }
/** Writes that may not be safe to repeat are sent once. */
const ONCE = { timeoutMs: 15_000 }

const toLeg = (l: ApiLeg): RouteLeg => ({
  label: l.label,
  distanceKm: l.distanceKm,
  minutes: l.minutes,
  stop: l.stop,
  steps: l.steps,
})

const originPoint = (o: ApiOrigin, fallback: RoutePoint): RoutePoint =>
  o.lat !== null && o.lng !== null ? { label: o.label ?? fallback.label, lat: o.lat, lng: o.lng } : fallback

function toRoute(id: string, req: TripRequest, legs: ApiLeg[], origin: ApiOrigin, path: Route["path"], totalKm: number, totalMinutes: number, source: string): Route {
  const last = legs.at(-1)?.stop
  return {
    id,
    origin: originPoint(origin, req.from),
    destination: last ?? req.to,
    path,
    legs: legs.map(toLeg),
    totalKm,
    totalMinutes,
    arriveBy: req.arriveBy,
    source: source === "google" ? "google" : "mock",
  }
}

function previewToRoute(req: TripRequest, p: ApiPreview): Route {
  return toRoute(crypto.randomUUID(), req, p.legs, p.origin, p.path, p.totalKm, p.totalMinutes, p.source)
}

function detailToRoute(req: TripRequest, d: ApiDetail): Route {
  return toRoute(d.id, req, d.legs, d.origin, d.path, d.km, d.minutes, d.routeSource)
}

const saved = (d: ApiDetail): SavedTrip => ({ id: d.id, legIds: d.legs.map((l) => l.id) })

/** A trip that started at "Current location" (or has no origin) has from = null. */
function tripFrom(o: ApiOrigin, label: string | null): RoutePoint | null {
  if (o.lat === null || o.lng === null || !o.label || o.label === CURRENT_LOCATION) return null
  return { label: label ?? o.label, lat: o.lat, lng: o.lng }
}

function detailToTrip(d: ApiDetail): Trip {
  return {
    id: d.id,
    name: d.name,
    date: d.date,
    km: d.km,
    from: tripFrom(d.origin, d.from),
    to: d.to,
    legs: d.legs.map(toLeg),
    departedAt: d.departedAt,
  }
}

/** The list has no legs, so a summary alone becomes a trip that can't be repeated or drawn. */
function summaryToTrip(s: ApiSummary): Trip {
  return { id: s.id, name: s.name, date: s.date, km: s.km, from: null, to: s.to, legs: [], departedAt: s.departedAt }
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

const getDetail = (id: string) => requestJson<ApiDetail>("GET", `/api/trips/${id}`, undefined, SAFE)

export const httpTripService: TripService = {
  async findRoute(req) {
    const p = await preview(req)
    return { legs: p.legs.map(toLeg), totalMinutes: p.totalMinutes }
  },

  async getDrivingRoute(req) {
    return previewToRoute(req, await preview(req))
  },

  async listTrips({ cursor, limit }) {
    const query = new URLSearchParams({ limit: String(limit) })
    if (cursor) query.set("cursor", cursor)
    const page = await requestJson<{ trips: ApiSummary[]; nextCursor: string | null }>("GET", `/api/trips?${query}`, undefined, SAFE)
    // The list has no legs or coordinates; fetch each trip so History can draw and repeat it.
    const trips = await Promise.all(
      page.trips.map((s) => getDetail(s.id).then(detailToTrip, () => summaryToTrip(s))),
    )
    return { trips, nextCursor: page.nextCursor }
  },

  async startTrip({ clientRequestId, request, name, date, departedAt }) {
    const d = await requestJson<ApiDetail>("POST", "/api/trips", { ...request, clientRequestId, name, date, departedAt }, SAFE)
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

  async restoreTrip(id) {
    await requestJson("POST", `/api/trips/${id}/restore`, undefined, ONCE)
  },
}
