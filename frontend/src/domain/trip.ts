import type { RoutePoint, RouteStep } from "./route"

/** What a trip starting at the device's position is called. */
export const CURRENT_LOCATION = "Current location"

/** The start of a trip made from a GPS fix, not a picked place. */
export const isCurrentLocation = (p: RoutePoint) => p.label === CURRENT_LOCATION

/**
 * Every place carries its coordinates: the app resolves a picked place (or the
 * GPS fix) before asking for a route, and the server never looks names up.
 */
export interface TripRequest {
  /** The GPS fix for "Current location". */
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
  /** null means the trip started from the current location (a repeat starts from where you are then). */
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
