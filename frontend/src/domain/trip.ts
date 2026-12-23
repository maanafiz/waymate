import type { RoutePoint, RouteStep } from "./route"

/** The label of a GPS start when its street address is not known. */
export const CURRENT_LOCATION = "Current location"

/** The start of a trip made from a GPS fix, not a picked place. Its label is the address (or "Current location"). */
export const isGpsStart = (p: RoutePoint) => p.gps === true

/** A stop on the way. `minutes` is how long the person plans to stay there; unset means not given. */
export type StopPoint = RoutePoint & { minutes?: number }

/** Stop times are whole minutes in 5-minute steps, from 0 to 4 hours. */
export const STOP_MINUTES_STEP = 5
export const MAX_STOP_MINUTES = 240

/** The next stop time after one tap of − or +. From unset, + starts at one step and − does nothing. */
export function stepStopMinutes(value: number | undefined, dir: -1 | 1): number | undefined {
  if (value === undefined) return dir === 1 ? STOP_MINUTES_STEP : undefined
  const next = Math.round(value / STOP_MINUTES_STEP) * STOP_MINUTES_STEP + dir * STOP_MINUTES_STEP
  return Math.min(MAX_STOP_MINUTES, Math.max(0, next))
}

/**
 * Every place carries its coordinates: the app resolves a picked place (or the
 * GPS fix) before asking for a route, and the server never looks names up.
 */
export interface TripRequest {
  /** The start. Marked `gps` when it is the device's fix. */
  from: RoutePoint
  to: RoutePoint
  stops: StopPoint[]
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
  /** How long the person plans to stay at this leg's stop. Never set on the last leg (the destination). */
  plannedMinutes?: number
}

/** The stops of a route again, with their planned stays, or null when a leg has no coordinates. The last leg is the destination. */
export function stopsFromLegs(legs: RouteLeg[]): StopPoint[] | null {
  const points = legs.flatMap((l) => (l.stop ? [l.stop] : []))
  if (points.length !== legs.length) return null
  return points.slice(0, -1).map((p, i) => {
    const minutes = legs[i].plannedMinutes
    return minutes === undefined ? p : { ...p, minutes }
  })
}

/** How a drive ended. */
export type TripStatus = "completed" | "cancelled"

export interface RouteResult {
  legs: RouteLeg[]
  totalMinutes: number
}

/** When to leave to arrive at `arriveAt`: the drive plus the stay at each stop. */
export function leaveTimeFor(arriveAt: Date, route: RouteResult) {
  const stays = route.legs.reduce((sum, leg) => sum + (leg.plannedMinutes ?? 0), 0)
  return new Date(arriveAt.getTime() - (route.totalMinutes + stays) * 60000)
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
