import type { Route, RouteStep } from "@/lib/route"

/**
 * The steps to drive, in order. Real steps are used when a leg has them.
 * Mock legs have none yet, so each gets two placeholder steps: carry on, then arrive.
 */
export function flattenSteps(route: Route): RouteStep[] {
  const out: RouteStep[] = []
  route.legs.forEach((leg) => {
    if (leg.steps.length > 0) {
      out.push(...leg.steps)
      return
    }
    const metres = leg.distanceKm * 1000
    const half = leg.minutes / 2
    out.push(
      {
        instruction: "Continue straight",
        maneuver: "straight",
        distanceM: metres,
        minutes: half,
        pathIndex: 0,
      },
      {
        instruction: `Arrive at ${leg.label}`,
        maneuver: "arrive",
        street: leg.label,
        distanceM: 0,
        minutes: leg.minutes - half,
        pathIndex: 0,
      }
    )
  })
  return out
}

export interface Remaining {
  minutes: number
  km: number
}

/** Time and distance left from the step at `index` to the end. */
export function remainingFrom(steps: RouteStep[], index: number): Remaining {
  const left = steps.slice(index)
  return {
    minutes: Math.max(0, Math.round(left.reduce((s, x) => s + x.minutes, 0))),
    km:
      Math.round((left.reduce((s, x) => s + x.distanceM, 0) / 1000) * 10) / 10,
  }
}

const clock = (d: Date) =>
  d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })

export const formatClock = clock

export function formatDuration(min: number): string {
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`
}

/** Next occurrence of "HH:mm" at or after `now`. */
function parseArriveBy(hhmm: string, now: Date): Date {
  const [h, m] = hhmm.split(":").map(Number)
  const d = new Date(now)
  d.setHours(h, m, 0, 0)
  if (d.getTime() < now.getTime() - 12 * 3600_000) d.setDate(d.getDate() + 1)
  return d
}

const ON_TRACK_MIN = 3

export type Punctuality = "late" | "early" | "on-track"

export interface ArriveByNote {
  kind: Punctuality
  text: string
}

/**
 * Compares the estimated arrival with the user's "arrive by" time.
 * Wording is hedged on purpose: it's an estimate, never a promise.
 */
export function arriveByNote(
  eta: Date,
  arriveBy: string | undefined,
  now: Date
): ArriveByNote | null {
  if (!arriveBy) return null
  const target = parseArriveBy(arriveBy, now)
  const diff = Math.round((eta.getTime() - target.getTime()) / 60000)
  const when = clock(target)
  if (diff > ON_TRACK_MIN)
    return {
      kind: "late",
      text: `You may be about ${formatDuration(diff)} late for your ${when} arrival.`,
    }
  if (diff < -ON_TRACK_MIN)
    return {
      kind: "early",
      text: `You should arrive about ${formatDuration(-diff)} before ${when}.`,
    }
  return { kind: "on-track", text: `On track for your ${when} arrival.` }
}
