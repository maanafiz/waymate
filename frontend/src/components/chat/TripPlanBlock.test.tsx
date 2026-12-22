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

  it("keeps the address the server gave the device position", async () => {
    const here = { label: "48 Kenmount Rd", lat: 47.56, lng: -52.71, gps: true }
    expect(await start(here)).toEqual(here)
  })

  it("passes null for an unnamed device position, so its address is looked up", async () => {
    expect(await start({ label: "Current location", lat: 47.56, lng: -52.71, gps: true })).toBeNull()
  })
})

describe("TripPlanBlock: times", () => {
  const stop = { label: "Avalon Mall", lat: 47.56, lng: -52.74 }
  const timed: Route = {
    ...route({ label: "Home", lat: 47.56, lng: -52.71 }),
    legs: [
      { label: "Avalon Mall", distanceKm: 2, minutes: 5, stop, steps: [], plannedMinutes: 30 },
      { label: "Mall", distanceKm: 3, minutes: 8, stop: to, steps: [] },
    ],
  }

  it("looks the route up with the stop times, shows the stay, and how the plan fits", async () => {
    const getDrivingRoute = vi.fn().mockResolvedValue(timed)
    const request = { from: { label: "Home", lat: 47.56, lng: -52.71 }, to, stops: [{ ...stop, minutes: 30 }], arriveBy: "16:30" }
    render(
      <TripPlanBlock
        part={{
          type: "trip-plan",
          request,
          departAt: "2026-12-21T15:40:00-03:30",
          arrival: { at: "2026-12-21T16:30:00-03:30", leaveBy: "2026-12-21T15:40:00-03:30", stopMinutes: 30, spareMinutes: 95 },
        }}
        service={{ getDrivingRoute } as unknown as TripService}
        onStart={vi.fn()}
      />,
    )
    expect(await screen.findByText(/stay 30 min/)).toBeTruthy()
    expect(getDrivingRoute).toHaveBeenCalledWith(request)
    expect(screen.getByText(/leave by .* to be on time/)).toBeTruthy()
    expect(screen.getByText(/includes 30 min at stops/)).toBeTruthy()
  })

  it("says how late leaving now is", async () => {
    render(
      <TripPlanBlock
        part={{
          type: "trip-plan",
          request: { from: { label: "Home", lat: 47.56, lng: -52.71 }, to, stops: [] },
          arrival: { at: "2026-12-21T14:55:00-03:30", leaveBy: "2026-12-21T13:40:00-03:30", stopMinutes: 0, lateMinutes: 25 },
        }}
        service={{ getDrivingRoute: vi.fn().mockResolvedValue(route({ label: "Home", lat: 47.56, lng: -52.71 })) } as unknown as TripService}
        onStart={vi.fn()}
      />,
    )
    expect(await screen.findByText(/25 min late if you leave now/)).toBeTruthy()
  })
})

