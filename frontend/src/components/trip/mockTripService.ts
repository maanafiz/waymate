import { NoRouteError, type Trip, type TripRequest } from "./types"
import { mockRoute } from "@/lib/mockRoute"
import type { TripService } from "./tripService"

// MOCK DATA: no backend exists yet. Everything here is fake.
// Type "nowhere" as destination to see the no-route state,
// "error" to see the error state.

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

let trips: Trip[] = [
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
      steps: [],
    }))
    return {
      legs,
      totalKm: Math.round(legs.reduce((s, l) => s + l.distanceKm, 0) * 10) / 10,
      totalMinutes: legs.reduce((s, l) => s + l.minutes, 0),
    }
  },
  // MOCK: always the same demo route, whatever was typed.
  async getDrivingRoute() {
    await wait(900)
    return mockRoute
  },
  async listTrips() {
    await wait(400)
    return [...trips]
  },
  async saveTrip(trip) {
    trips = [trip, ...trips]
  },
  async deleteTrip(id) {
    trips = trips.filter((t) => t.id !== id)
  },
  async restoreTrip(trip) {
    trips = [...trips, trip].sort((a, b) => b.date.localeCompare(a.date))
  },
}
