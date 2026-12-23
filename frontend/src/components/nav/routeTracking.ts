import type { Route, RouteStep } from "@/domain/route"
import { distanceM, type LatLng } from "@/lib/geo"
import { flattenSteps } from "./tripProgress"

/** Within this distance of a stop, it counts as reached. */
export const ARRIVE_M = 40
/** Further than this from the route line, a reading counts as off the route. */
export const OFF_ROUTE_M = 50
/** Off-route readings in a row before the driver is told, so one bad reading does nothing. */
export const OFF_ROUTE_FIXES = 3
/** Readings less accurate than this are ignored. */
export const MAX_ACCURACY_M = 50
/** After a stop, going off the line is fine (parking, another exit) until this far from it. */
const LEAVE_STOP_M = 300
/** How far along the route to look for the driver, behind and ahead of the last place found. */
const LOOK_BEHIND_M = 30
const LOOK_AHEAD_M = 500
/** Driving past a stop on the other side of the road isn't arriving: this much of the drive may be left. */
const ARRIVE_ROUTE_LEFT_M = 150
/** Metres of extra distance charged per metre ahead, so a road driven twice matches the first pass. */
const AHEAD_PENALTY = 0.05

/** A route measured once, ready to follow. Distances are metres along the route line. */
export interface Track {
  route: Route
  steps: RouteStep[]
  /** Distance along the line of each path point. */
  along: number[]
  /** Distance along the line where each step starts. */
  starts: number[]
  /** False when the route has no step positions, so a GPS position can't pick a step. */
  followable: boolean
}

/** A reading from the device's GPS. */
export interface Fix {
  position: LatLng
  accuracy: number | null
  /** When it was taken, in epoch milliseconds. */
  at: number | null
}

export interface Progress {
  /** The step being driven, or the arrive step while at a stop. Never goes back. */
  index: number
  /** Metres along the route line. Never goes back. */
  along: number
  /** Off-route readings in a row. */
  offFixes: number
  /** The driver is on the line, so leaving it means something. */
  joined: boolean
  /** Time of the last reading used, for the arrival time. */
  at: number | null
}

export function buildTrack(route: Route): Track {
  const steps = flattenSteps(route)
  const along: number[] = []
  route.path.forEach((p, i) => along.push(i === 0 ? 0 : along[i - 1] + distanceM(route.path[i - 1], p)))
  return {
    route,
    steps,
    along,
    starts: steps.map((s) => along[s.pathIndex] ?? 0),
    // Without step positions the backend sends 0 for every road step.
    followable: along.length > 1 && (steps.length < 3 || steps.some((s) => s.maneuver !== "arrive" && s.pathIndex > 0)),
  }
}

export const START: Progress = { index: 0, along: 0, offFixes: 0, joined: false, at: null }

/** The nearest place on the line between two distances along it, and how far off the line the position is. */
export function locateOnRoute(
  track: Track,
  position: LatLng,
  from: number,
  to: number,
): { along: number; offM: number } | null {
  const { along, route } = track
  // Flat metres around the position: exact enough for the short distances here.
  const mLat = 111_195
  const mLng = mLat * Math.cos((position.lat * Math.PI) / 180)
  const flat = (p: LatLng) => ({ x: (p.lng - position.lng) * mLng, y: (p.lat - position.lat) * mLat })

  let best: { along: number; offM: number } | null = null
  let bestScore = Infinity
  for (let i = 1; i < along.length && along[i - 1] <= to; i++) {
    if (along[i] < from) continue
    const length = along[i] - along[i - 1]
    const a = flat(route.path[i - 1])
    const b = flat(route.path[i])
    const dx = b.x - a.x
    const dy = b.y - a.y
    const squared = dx * dx + dy * dy
    // How far along this piece the nearest point is, kept inside the piece and the search range.
    const nearest = squared > 0 ? -(a.x * dx + a.y * dy) / squared : 0
    const low = length > 0 ? Math.max(0, (from - along[i - 1]) / length) : 0
    const high = length > 0 ? Math.min(1, (to - along[i - 1]) / length) : 0
    const t = Math.min(high, Math.max(low, nearest))
    const offM = Math.hypot(a.x + t * dx, a.y + t * dy)
    const at = along[i - 1] + t * length
    const score = offM + (at - from) * AHEAD_PENALTY
    if (score < bestScore) {
      bestScore = score
      best = { along: at, offM }
    }
  }
  return best
}

/** Where the drive is after a GPS reading. */
export function followFix(track: Track, progress: Progress, fix: Fix): Progress {
  const { steps, starts, route } = track
  if (!track.followable || (fix.accuracy ?? 0) > MAX_ACCURACY_M) return progress
  if (progress.index >= steps.length - 1) return progress // the trip is over

  const next = { ...progress, at: fix.at }
  const atStop = steps[progress.index].maneuver === "arrive"
  const stopPoint = route.path[steps[progress.index].pathIndex]
  const fromStopM = atStop && stopPoint ? distanceM(fix.position, stopPoint) : 0
  if (atStop && fromStopM <= ARRIVE_M) return { ...next, offFixes: 0 }

  // Look no further than the next stop, so a stop is never skipped.
  const first = atStop ? progress.index + 1 : progress.index
  const arrive = steps.findIndex((s, i) => i >= first && s.maneuver === "arrive")
  if (arrive < 0) return progress
  const end = starts[arrive]
  const from = Math.max(starts[first], progress.along - LOOK_BEHIND_M)
  const found = locateOnRoute(track, fix.position, from, Math.min(end, progress.along + LOOK_AHEAD_M))

  if (!found || found.offM > OFF_ROUTE_M) {
    const counts = progress.joined || (atStop && fromStopM > LEAVE_STOP_M)
    return { ...next, offFixes: counts ? progress.offFixes + 1 : 0 }
  }

  const along = Math.max(progress.along, found.along)
  if (end - found.along <= ARRIVE_ROUTE_LEFT_M && distanceM(fix.position, route.path[steps[arrive].pathIndex]) <= ARRIVE_M)
    return { ...next, index: arrive, along: end, offFixes: 0, joined: false }

  let index = first
  while (index + 1 < arrive && starts[index + 1] <= along) index++
  return { ...next, index, along, offFixes: 0, joined: true }
}

/** Mock: the drive moved to the start of the next step. */
export function nextStepProgress(track: Track, progress: Progress): Progress {
  const index = Math.min(progress.index + 1, track.steps.length - 1)
  return { ...progress, index, along: track.starts[index], offFixes: 0, joined: true }
}

/** How much of the current step is left, from 1 (just started) to 0. */
export function stepLeft(track: Track, { index, along }: Progress): number {
  const length = (track.starts[index + 1] ?? 0) - track.starts[index]
  return length > 0 ? Math.min(1, Math.max(0, (track.starts[index + 1] - along) / length)) : 1
}
