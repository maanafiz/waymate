import { describe, expect, it } from "vitest"
import { leaveTimeFor, stepStopMinutes, stopsFromLegs, type RouteLeg } from "./trip"

describe("stepStopMinutes", () => {
  it("+ from unset starts at 5; − from unset stays unset", () => {
    expect(stepStopMinutes(undefined, 1)).toBe(5)
    expect(stepStopMinutes(undefined, -1)).toBeUndefined()
  })

  it("moves in 5-minute steps and stays within 0 and 240", () => {
    expect(stepStopMinutes(20, 1)).toBe(25)
    expect(stepStopMinutes(20, -1)).toBe(15)
    expect(stepStopMinutes(0, -1)).toBe(0)
    expect(stepStopMinutes(240, 1)).toBe(240)
  })

  it("snaps an odd value to the 5-minute grid", () => {
    expect(stepStopMinutes(12, 1)).toBe(15)
  })
})

const leg = (label: string, plannedMinutes?: number): RouteLeg => ({
  label,
  distanceKm: 1,
  minutes: 3,
  stop: { label, lat: 47.5, lng: -52.7 },
  steps: [],
  ...(plannedMinutes !== undefined && { plannedMinutes }),
})

describe("stopsFromLegs", () => {
  it("gives the stops with their planned times, without the destination", () => {
    expect(stopsFromLegs([leg("Irving", 20), leg("Cafe"), leg("Mall")])).toEqual([
      { label: "Irving", lat: 47.5, lng: -52.7, minutes: 20 },
      { label: "Cafe", lat: 47.5, lng: -52.7 },
    ])
  })

  it("is null when a leg has no coordinates", () => {
    expect(stopsFromLegs([{ ...leg("Irving"), stop: undefined }, leg("Mall")])).toBeNull()
  })
})

describe("leaveTimeFor", () => {
  it("leaves earlier by the drive and every stay", () => {
    const leg = (plannedMinutes?: number) => ({ plannedMinutes }) as RouteLeg
    const route = { totalMinutes: 27, legs: [leg(15), leg(30), leg()] }
    expect(leaveTimeFor(new Date(2026, 11, 22, 9, 0), route)).toEqual(new Date(2026, 11, 22, 7, 48))
  })
})
