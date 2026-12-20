import type { RoutePoint, RouteStep } from "./route"

/** The label of a GPS start when its street address is not known. */
export const CURRENT_LOCATION = "Current location"

/** The start of a trip made from a GPS fix, not a picked place. Its label is the address (or "Current location"). */
export const isGpsStart = (p: RoutePoint) => p.gps === true

/**
 * Every place carries its coordinates: the app resolves a picked place (or the
 * GPS fix) before asking for a route, and the server never looks names up.
 */
export interface TripRequest {
  /** The start. Marked `gps` when it is the device's fix. */
  from: RoutePoint
  to: RoutePoint
  stops: RoutePoint[]
  /** "HH:mm" in local time, optional */
  arriveBy?: string
}

export interface RouteLeg {
  label: string
  distanceKm: number
  minutes: number
  /** Where this leg ends. Missing for legs that have no coordinates yet. */
  stop?: RoutePoint
  /** Turn-by-turn steps. May be empty. */
  steps: RouteStep[]
}

/** How a drive ended. */
export type TripStatus = "completed" | "cancelled"

export interface RouteResult {
  legs: RouteLeg[]
  totalMinutes: number
}

export interface Trip {
  id: string
  name: string
  /** ISO date */
  date: string
  km: number
  /** Where the trip started. A GPS start (`gps`) is repeated from where you are then; null means unknown, treated the same. */
  from: RoutePoint | null
  to: string
  /** Legs in order; the last one ends at `to`. */
  legs: RouteLeg[]
  /** "HH:mm" departure time */
  departedAt: string
  /** A few points of the route's shape, for the small drawing in History. */
  thumb?: { lat: number; lng: number }[]
}

/** Thrown by TripService.findRoute when no driving route exists. */
export class NoRouteError extends Error {
  constructor() {
    super("No route found")
    this.name = "NoRouteError"
  }
}
