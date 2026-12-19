import type { RoutePoint, RouteStep } from "@/lib/route"

export interface TripRequest {
  /** null means "use current location" */
  from: string | null
  to: string
  stops: string[]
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

export interface RouteResult {
  legs: RouteLeg[]
  totalKm: number
  totalMinutes: number
}

export interface Trip {
  id: string
  name: string
  /** ISO date */
  date: string
  km: number
  /** null means the trip started from the current location */
  from: string | null
  to: string
  /** Legs in order; the last one ends at `to`. */
  legs: RouteLeg[]
  /** "HH:mm" departure time */
  departedAt: string
}

/** Thrown by TripService.findRoute when no driving route exists. */
export class NoRouteError extends Error {
  constructor() {
    super("No route found")
    this.name = "NoRouteError"
  }
}
