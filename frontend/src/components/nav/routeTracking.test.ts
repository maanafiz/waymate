import { describe, expect, it } from "vitest"
import { buildTrack, followFix, locateOnRoute, START, stepLeft, type Progress } from "./routeTracking"
import { east, testRoute } from "./testRoute"

const track = buildTrack(testRoute)
const follow = (progress: Progress, ...fixes: ReturnType<typeof east>[]) =>
  fixes.reduce((p, position, i) => followFix(track, p, { position, accuracy: 10, at: i }), progress)

describe("following the route", () => {
  it("moves to the step the driver is on and measures what is left of it", () => {
    const p = follow(START, east(100), east(250))
    expect(p.index).toBe(0)
    expect(stepLeft(track, p)).toBeCloseTo(0.5, 1)
    expect(follow(p, east(600)).index).toBe(1)
  })

  it("never goes back when a reading jitters", () => {
    const p = follow(START, east(300), east(510), east(495))
    expect(p.index).toBe(1)
    expect(p.along).toBeCloseTo(510, 0)
  })

  it("stops at a stop, then carries on to the next leg", () => {
    const atStop = follow(START, east(400), east(800), east(970))
    expect(atStop.index).toBe(2)
    expect(follow(atStop, east(1010)).index).toBe(2)
    expect(follow(atStop, east(1100)).index).toBe(3)
  })

  it("never skips a stop, however far the reading jumps", () => {
    expect(follow(START, east(400), east(800), east(1300)).index).toBeLessThan(3)
  })

  it("reaches the destination", () => {
    expect(follow(START, east(400), east(800), east(1000), east(1300), east(1480)).index).toBe(4)
  })

  it("matches the first pass of a road that is driven twice", () => {
    const back = buildTrack({ ...testRoute, path: [east(0), east(200), east(0)] })
    expect(locateOnRoute(back, east(100), 0, 400)?.along).toBeCloseTo(100, 0)
    expect(locateOnRoute(back, east(100), 250, 400)?.along).toBeCloseTo(300, 0)
  })
})

describe("leaving the route", () => {
  it("counts readings away from the line, and forgets them when back on it", () => {
    const off = follow(START, east(100), east(150, 80), east(200, 120), east(250, 160))
    expect(off.offFixes).toBe(3)
    expect(follow(off, east(260)).offFixes).toBe(0)
  })

  it("ignores inaccurate readings", () => {
    const p = follow(START, east(100))
    expect(followFix(track, p, { position: east(150, 300), accuracy: 120, at: 9 })).toBe(p)
  })

  it("does not count before the driver has joined the route", () => {
    expect(follow(START, east(0, 900), east(0, 900), east(0, 900), east(0, 900)).offFixes).toBe(0)
  })

  it("allows parking at a stop, but not driving away from it another way", () => {
    const atStop = follow(START, east(400), east(800), east(1000))
    expect(follow(atStop, east(1000, 120), east(1000, 120), east(1000, 120)).offFixes).toBe(0)
    expect(follow(atStop, east(1000, 400), east(1000, 450), east(1000, 500)).offFixes).toBe(3)
  })
})

it("does not follow a route without step positions", () => {
  const steps = testRoute.legs[0].steps.map((s, i) => ({ ...s, pathIndex: i === 2 ? 3 : 0 }))
  const flat = buildTrack({ ...testRoute, legs: [{ ...testRoute.legs[0], steps }] })
  expect(followFix(flat, START, { position: east(600), accuracy: 5, at: 0 })).toBe(START)
})
