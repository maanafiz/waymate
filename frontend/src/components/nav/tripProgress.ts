import type { Route, RouteStep } from "@/domain/route"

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

export const formatClock = (d: Date) =>
  d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })

export function formatDuration(min: number): string {
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`
}
