import type { Route, RouteStep } from "@/domain/route"

/** The steps to drive, in order: each leg's own turn-by-turn steps, ending with its arrive step. */
export function flattenSteps(route: Route): RouteStep[] {
  return route.legs.flatMap((leg) => leg.steps)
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

/** How many legs are finished when the step at `index` is current (the arrive step itself doesn't count yet). */
export function arrivedLegsBefore(steps: RouteStep[], index: number): number {
  return steps.slice(0, index).filter((s) => s.maneuver === "arrive").length
}
