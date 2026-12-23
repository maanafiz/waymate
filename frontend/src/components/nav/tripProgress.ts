import type { Route, RouteStep } from "@/domain/route"
import type { RouteLeg } from "@/domain/trip"
import type { LatLng } from "@/lib/geo"

/** The steps to drive, in order: each leg's own turn-by-turn steps, ending with its arrive step. */
export function flattenSteps(route: Route): RouteStep[] {
  return route.legs.flatMap((leg) => leg.steps)
}

/** Where a step starts on the route line, or null when the route has no such point. */
export function positionAtStep(route: Route, step: RouteStep): LatLng | null {
  return route.path[step.pathIndex] ?? null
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

/** Planned stays at the stops not reached yet. The last leg is the destination and has none. */
export function plannedStopMinutesLeft(legs: RouteLeg[], arrivedLegs: number): number {
  return legs.slice(arrivedLegs, -1).reduce((sum, l) => sum + (l.plannedMinutes ?? 0), 0)
}

/** Driving plus the planned stops still ahead, from the step at `index`. */
export function remainingWithStops(route: Route, steps: RouteStep[], index: number): Remaining {
  const driving = remainingFrom(steps, index)
  return { ...driving, minutes: driving.minutes + plannedStopMinutesLeft(route.legs, arrivedLegsBefore(steps, index)) }
}

/** How many legs are finished when the step at `index` is current (the arrive step itself doesn't count yet). */
export function arrivedLegsBefore(steps: RouteStep[], index: number): number {
  return steps.slice(0, index).filter((s) => s.maneuver === "arrive").length
}
