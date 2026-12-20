import type { RoutePoint } from "@/domain/route"
import { isCurrentLocation, NoRouteError, type RouteLeg, type Trip, type TripRequest } from "@/domain/trip"
import { mockRoute } from "@/lib/mockRoute"
import type { TripService } from "./trip-service"

// MOCK DATA: no backend exists yet. Everything here is fake.
// Type "nowhere" as destination to see the no-route state,
// "error" to see the error state.

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** MOCK: made-up coordinates near downtown St. John's, stable for a given name. */
function mockPlace(label: string): RoutePoint {
  let h = 2166136261
  for (const c of label.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h >>>= 0
  return {
    label,
    lat: 47.5615 + ((h % 1000) / 1000 - 0.5) * 0.08,
    lng: -52.7126 + (((h >>> 10) % 1000) / 1000 - 0.5) * 0.12,
  }
}

/** A fake trip written with place names; coordinates are filled in below. */
type MockTrip = Omit<Trip, "from"> & { from: string | null }
const withCoords = (t: MockTrip): Trip => ({
  ...t,
  from: t.from ? mockPlace(t.from) : null,
  legs: t.legs.map((l): RouteLeg => ({ ...l, stop: mockPlace(l.label) })),
})

const seed: MockTrip[] = [
  {
    id: "1", name: "Avalon Mall", date: "2026-12-17", km: 8.4,
    from: null, to: "Avalon Mall", departedAt: "10:15",
    legs: [
      { label: "Tim Hortons, Topsail Rd", distanceKm: 3.1, minutes: 9, steps: [] },
      { label: "Avalon Mall", distanceKm: 5.3, minutes: 12, steps: [] },
    ],
  },
  {
    id: "2", name: "Signal Hill", date: "2026-12-14", km: 6.1,
    from: "Memorial University", to: "Signal Hill", departedAt: "14:40",
    legs: [{ label: "Signal Hill", distanceKm: 6.1, minutes: 16, steps: [] }],
  },
  {
    id: "3", name: "Quidi Vidi Village", date: "2026-12-10", km: 5.7,
    from: null, to: "Quidi Vidi Village", departedAt: "09:05",
    legs: [
      { label: "Churchill Square", distanceKm: 2.4, minutes: 8, steps: [] },
      { label: "Quidi Vidi Village", distanceKm: 3.3, minutes: 10, steps: [] },
    ],
  },
]

// MOCK: older fake trips so infinite scroll has something to page through.
const places = [
  "Cape Spear", "Bannerman Park", "Signal Hill", "Torbay Beach", "Petty Harbour",
  "Memorial University", "Churchill Square", "Quidi Vidi Village", "Topsail Beach",
  "Bowring Park", "Logy Bay", "Paradise Superstore", "Mount Pearl Frosty Fest",
]
const older: MockTrip[] = Array.from({ length: 40 }, (_, i) => {
  const to = places[i % places.length]
  const d = new Date("2026-12-08T12:00:00")
  d.setDate(d.getDate() - i * 2)
  const km = Math.round((3 + ((i * 17) % 90) / 10) * 10) / 10
  return {
    id: `old-${i}`, name: to, date: d.toISOString().slice(0, 10), km,
    from: i % 3 === 0 ? null : places[(i + 5) % places.length], to,
    departedAt: `${String(8 + (i % 10)).padStart(2, "0")}:${i % 2 ? "30" : "10"}`,
    legs: [{ label: to, distanceKm: km, minutes: Math.round(km * 2.5), steps: [] }],
  }
})
let trips: Trip[] = [...seed, ...older].map(withCoords)
/** MOCK: deleted trips, kept so Undo can bring one back by id. */
let removed: Trip[] = []

export const mockTripService: TripService = {
  async findRoute(req: TripRequest) {
    await wait(900)
    const to = req.to.label.trim().toLowerCase()
    if (to === "error") throw new Error("Mock failure")
    if (to === "nowhere") throw new NoRouteError()
    const labels = [...req.stops, req.to].map((p) => p.label)
    const legs = labels.map((label, i) => ({
      label,
      distanceKm: Math.round((2 + ((i * 37 + label.length * 13) % 60) / 10) * 10) / 10,
      minutes: 6 + ((i * 11 + label.length * 5) % 20),
      steps: [],
    }))
    return {
      legs,
      totalMinutes: legs.reduce((s, l) => s + l.minutes, 0),
    }
  },
  // MOCK: always the same demo route, whatever was typed.
  async getDrivingRoute() {
    await wait(900)
    return mockRoute
  },
  // MOCK paging: the cursor is just an index into the array.
  async listTrips({ cursor, limit }) {
    await wait(400)
    const start = cursor ? Number(cursor) : 0
    const end = start + limit
    return {
      trips: trips.slice(start, end),
      nextCursor: end < trips.length ? String(end) : null,
    }
  },
  async startTrip({ clientRequestId, request, route, name, date, departedAt }) {
    // Same id twice means a retry: don't add the trip again.
    if (!trips.some((t) => t.id === clientRequestId)) {
      trips = [
        {
          id: clientRequestId,
          name,
          date,
          km: route.totalKm,
          from: isCurrentLocation(request.from) ? null : request.from,
          to: route.destination.label,
          legs: route.legs,
          departedAt,
        },
        ...trips,
      ]
    }
    return { id: clientRequestId, legIds: route.legs.map((_, i) => `${clientRequestId}-${i}`) }
  },
  async markArrived() {},
  async endTrip() {},
  async rerouteTrip(tripId) {
    await wait(900)
    return { route: mockRoute, trip: { id: tripId, legIds: mockRoute.legs.map((_, i) => `${tripId}-${i}`) } }
  },
  async deleteTrip(id) {
    removed = [...removed, ...trips.filter((t) => t.id === id)]
    trips = trips.filter((t) => t.id !== id)
  },
  async restoreTrip(id) {
    const trip = removed.find((t) => t.id === id)
    if (!trip) return
    removed = removed.filter((t) => t !== trip)
    trips = [...trips, trip].sort((a, b) => b.date.localeCompare(a.date))
  },
}
