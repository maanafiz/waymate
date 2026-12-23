import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { StrictMode } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { LatLng } from "@/lib/geo"
import { DrivingScreen } from "./DrivingScreen"
import { east, testRoute } from "./testRoute"

// The map buttons need Google Maps.
vi.mock("./DrivingMapControls", () => ({ DrivingMapControls: () => null }))

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function drive() {
  const calls = {
    onSimulate: vi.fn(),
    onFinish: vi.fn(),
    onArrived: vi.fn(),
    onReroute: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn(),
  }
  const ui = (position: LatLng, simulated = false) => (
    <StrictMode>
      <DrivingScreen
        route={testRoute}
        location={{ status: "granted", position, accuracy: 10, fixedAt: Date.now(), request: () => {} }}
        simulated={simulated}
        {...calls}
      />
    </StrictMode>
  )
  const view = render(ui(east(0)))
  return { ...calls, gps: (m: number, off = 0) => view.rerender(ui(east(m, off))), mock: (p: LatLng) => view.rerender(ui(p, true)) }
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

it("shows the turn ahead and the distance to it as the GPS moves", () => {
  const { gps } = drive()
  expect(screen.getByText("Turn left onto B St")).toBeTruthy()
  gps(300)
  expect(screen.getByText("200 m")).toBeTruthy()
  gps(600)
  expect(screen.getByText("You will arrive at Gas")).toBeTruthy()
  expect(screen.getByText("400 m")).toBeTruthy()
})

it("reports each stop once, then completes and closes the trip", async () => {
  const { gps, onArrived, onFinish, onClose } = drive()
  for (const m of [300, 600, 900, 1000, 1005]) gps(m)
  expect(screen.getByText("You've arrived at Gas")).toBeTruthy()
  expect(onArrived.mock.calls).toEqual([[0]])
  for (const m of [1100, 1300, 1490, 1500]) gps(m)
  expect(onArrived.mock.calls).toEqual([[0], [1]])
  expect(onFinish.mock.calls).toEqual([["completed"]])
  await wait(5000)
  expect(onClose).toHaveBeenCalledTimes(1)
})

it("reroutes once when the driver leaves the route, then waits before asking again", async () => {
  const { gps, onReroute } = drive()
  gps(100)
  for (const off of [80, 120]) gps(150, off)
  await wait(3000)
  expect(onReroute).not.toHaveBeenCalled()
  gps(150, 160)
  expect(screen.getByText("You've left the route")).toBeTruthy()
  await wait(2000)
  expect(onReroute.mock.calls).toEqual([[0]])
  gps(150, 200)
  await wait(20_000)
  expect(onReroute).toHaveBeenCalledTimes(1)
  await wait(10_000)
  expect(onReroute).toHaveBeenCalledTimes(2)
})

it("does not reroute when the driver comes straight back", async () => {
  const { gps, onReroute } = drive()
  gps(100)
  for (const off of [80, 120, 160]) gps(150, off)
  await wait(1000)
  gps(200)
  await wait(5000)
  expect(onReroute).not.toHaveBeenCalled()
})

it("moves a simulated position step by step to the end", () => {
  const { mock, onSimulate, onArrived, onFinish } = drive()
  const tap = () => {
    fireEvent.click(screen.getByText("Demo"))
    mock(onSimulate.mock.lastCall![0])
  }
  tap()
  expect(onSimulate.mock.lastCall![0]).toEqual(testRoute.path[1])
  expect(screen.getByText("Simulated GPS")).toBeTruthy()
  tap()
  expect(screen.getByText("You've arrived at Gas")).toBeTruthy()
  tap()
  expect(screen.getByText("You will arrive at Mall")).toBeTruthy()
  tap()
  expect(onArrived.mock.calls).toEqual([[0], [1]])
  expect(onFinish.mock.calls).toEqual([["completed"]])
})
