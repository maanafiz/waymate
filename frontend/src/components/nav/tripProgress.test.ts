import { describe, expect, it } from "vitest"
import type { Route, RouteStep } from "@/domain/route"
import type { RouteLeg } from "@/domain/trip"
import { flattenSteps, plannedStopMinutesLeft, positionAtStep, remainingWithStops } from "./tripProgress"

const step = (minutes: number, maneuver: RouteStep["maneuver"] = "straight"): RouteStep => ({
  instruction: maneuver,
  maneuver,
  distanceM: 1000,
  minutes,
  pathIndex: 0,
})
const leg = (plannedMinutes?: number): RouteLeg => ({
  label: "x",
  distanceKm: 2,
  minutes: 10,
  steps: [step(5), step(5, "arrive")],
  ...(plannedMinutes !== undefined && { plannedMinutes }),
})
const route = (legs: RouteLeg[]): Route => ({
  id: "r",
  origin: { label: "Home", lat: 0, lng: 0 },
  destination: { label: "Mall", lat: 0, lng: 0 },
  path: [],
  legs,
  totalKm: 0,
  totalMinutes: 0,
  source: "google",
})

describe("positionAtStep", () => {
  const path = [
    { lat: 47.5, lng: -52.7 },
    { lat: 47.6, lng: -52.8 },
  ]

  it("is the point on the route line where the step starts", () => {
    expect(positionAtStep({ ...route([]), path }, { ...step(5), pathIndex: 1 })).toEqual(path[1])
  })

  it("is null when the route line has no such point", () => {
    expect(positionAtStep({ ...route([]), path }, { ...step(5), pathIndex: 2 })).toBeNull()
  })
})

describe("plannedStopMinutesLeft", () => {
  it("adds the stays at stops not reached yet, never the destination", () => {
    const legs = [leg(20), leg(15), leg(30)]
    expect(plannedStopMinutesLeft(legs, 0)).toBe(35)
    expect(plannedStopMinutesLeft(legs, 1)).toBe(15)
    expect(plannedStopMinutesLeft(legs, 2)).toBe(0)
  })

  it("counts a stop without a time as zero", () => {
    expect(plannedStopMinutesLeft([leg(), leg(10), leg()], 0)).toBe(10)
  })
})

describe("remainingWithStops", () => {
  it("is the drive left plus the stays ahead, and drops a stay once its stop is passed", () => {
    const r = route([leg(20), leg()])
    const steps = flattenSteps(r)
    expect(remainingWithStops(r, steps, 0).minutes).toBe(20 + 20)
    // Past the first stop's arrive step: only the last leg's drive is left.
    expect(remainingWithStops(r, steps, 2).minutes).toBe(10)
  })
})
