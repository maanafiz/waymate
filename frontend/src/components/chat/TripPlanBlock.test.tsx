import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { Route, RoutePoint } from "@/domain/route"
import type { TripService } from "@/services"
import { TripPlanBlock } from "./TripPlanBlock"

const to = { label: "Mall", lat: 47.55, lng: -52.77 }
const route = (origin: RoutePoint): Route => ({
  id: "r",
  origin,
  destination: to,
  path: [],
  legs: [{ label: "Mall", distanceKm: 3, minutes: 8, stop: to, steps: [] }],
  totalKm: 3,
  totalMinutes: 8,
  source: "google",
})

async function start(from: RoutePoint) {
  const getDrivingRoute = vi.fn().mockResolvedValue(route(from))
  const onStart = vi.fn()
  render(
    <TripPlanBlock
      part={{ type: "trip-plan", request: { from, to, stops: [] } }}
      service={{ getDrivingRoute } as unknown as TripService}
      onStart={onStart}
    />,
  )
  fireEvent.click(await screen.findByRole("button", { name: "Start trip" }))
  return onStart.mock.calls[0][1]
}

afterEach(cleanup)

describe("TripPlanBlock: Start trip", () => {
  it("passes on a start the person named", async () => {
    const home = { label: "Home", lat: 47.56, lng: -52.71 }
    expect(await start(home)).toEqual(home)
  })

  it("passes null for the device position, so its address is looked up", async () => {
    expect(await start({ label: "Current location", lat: 47.56, lng: -52.71, gps: true })).toBeNull()
  })
})
