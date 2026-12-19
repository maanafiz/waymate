import { NoRouteError, type Trip, type TripRequest } from "./types"
import type { TripService } from "./tripService"

// MOCK DATA: no backend exists yet. Everything here is fake.
// Type "nowhere" as destination to see the no-route state,
// "error" to see the error state.

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

let trips: Trip[] = [
  { id: "1", name: "Avalon Mall", date: "2026-12-17", km: 8.4 },
  { id: "2", name: "Signal Hill", date: "2026-12-14", km: 6.1 },
  { id: "3", name: "Quidi Vidi Village", date: "2026-12-10", km: 5.7 },
]

export const mockTripService: TripService = {
  async findRoute(req: TripRequest) {
    await wait(900)
    const to = req.to.trim().toLowerCase()
    if (to === "error") throw new Error("Mock failure")
    if (to === "nowhere") throw new NoRouteError()
    const labels = [...req.stops, req.to]
    const legs = labels.map((label, i) => ({
      label,
      distanceKm: Math.round((2 + ((i * 37 + label.length * 13) % 60) / 10) * 10) / 10,
      minutes: 6 + ((i * 11 + label.length * 5) % 20),
    }))
    return {
      legs,
      totalKm: Math.round(legs.reduce((s, l) => s + l.distanceKm, 0) * 10) / 10,
      totalMinutes: legs.reduce((s, l) => s + l.minutes, 0),
    }
  },
  async listTrips() {
    await wait(400)
    return [...trips]
  },
  async deleteTrip(id) {
    trips = trips.filter((t) => t.id !== id)
  },
  async restoreTrip(trip) {
    trips = [...trips, trip].sort((a, b) => b.date.localeCompare(a.date))
  },
}
