import type { RouteLeg } from "@/domain/trip"

/** A named place on a route. */
export interface RoutePoint {
  label: string
  lat: number
  lng: number
  /** Set on the start of a trip made from the device's GPS fix; the label is then its address. */
  gps?: boolean
}

export interface RouteStep {
  instruction: string
  maneuver: "left" | "right" | "straight" | "uturn" | "arrive"
  street?: string
  distanceM: number
  minutes: number
  /** Index into the route-level `path` where this step starts. */
  pathIndex: number
}

/**
 * The one route shape shared by Mate chat, the main map, Add Trip and the
 * driving screen. `legs` is defined in domain/trip.ts; each leg carries its own
 * stop (the last leg's stop is the destination) and its turn-by-turn steps.
 */
export interface Route {
  id: string
  origin: RoutePoint
  destination: RoutePoint
  /** Ordered points the map draws as the route line. */
  path: { lat: number; lng: number }[]
  legs: RouteLeg[]
  totalKm: number
  totalMinutes: number
  /** "HH:mm" in local time. */
  arriveBy?: string
  /** Where the route came from. "google" when the backend used the real routing provider. */
  source: "google"
}
