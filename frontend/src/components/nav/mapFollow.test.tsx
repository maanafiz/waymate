import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { LatLng } from "@/lib/geo"
import { DrivingScreen } from "./DrivingScreen"
import { east, testRoute } from "./testRoute"

// A stand-in for the Google map: it remembers its centre and lets a test drag it.
const map = vi.hoisted(() => {
  const listeners: Record<string, () => void> = {}
  return {
    center: null as unknown,
    zoom: 13,
    drag() {
      this.center = "elsewhere"
      listeners.dragstart?.()
    },
    addListener: (name: string, fn: () => void) => {
      listeners[name] = fn
      return { remove: () => delete listeners[name] }
    },
    panTo(p: unknown) {
      this.center = p
    },
    getZoom() {
      return this.zoom
    },
    setZoom(z: number) {
      this.zoom = z
    },
    moveCamera(c: { center: unknown; zoom: number }) {
      this.center = c.center
      this.zoom = c.zoom
    },
  }
})
vi.mock("@vis.gl/react-google-maps", async (original) => ({ ...(await original<object>()), useMap: () => map }))

let gps: (position: LatLng) => void

function App({ real }: { real: LatLng }) {
  const [simulated, setSimulated] = useState<LatLng | null>(null)
  return (
    <DrivingScreen
      route={testRoute}
      location={{ status: "granted", position: simulated ?? real, accuracy: 10, fixedAt: 0, request: () => {} }}
      simulated={simulated !== null}
      onSimulate={setSimulated}
      onFinish={() => {}}
      onArrived={() => {}}
      onReroute={async () => {}}
      onClose={() => {}}
    />
  )
}

const tapThen = () => fireEvent.click(screen.getByText("Demo"))
const drag = () => act(() => map.drag())

beforeEach(() => {
  map.center = null
  map.zoom = 13
  const view = render(<App real={east(0)} />)
  gps = (p) => view.rerender(<App real={p} />)
})
afterEach(cleanup)

it("moves in close and follows the GPS", () => {
  expect(map.zoom).toBe(17)
  gps(east(100))
  expect(map.center).toEqual(east(100))
})

it("follows every simulated step, also after the map was dragged", () => {
  tapThen()
  expect(map.center).toEqual(testRoute.path[1])
  drag()
  tapThen()
  expect(map.center).toEqual(testRoute.path[3])
  // Leaving a stop starts at the stop itself: the map still comes back to it.
  drag()
  tapThen()
  expect(map.center).toEqual(testRoute.path[3])
})

it("comes back to the simulated position when it is the same place and the map moved without a drag", () => {
  tapThen()
  tapThen()
  map.center = "zoomed elsewhere with the wheel"
  tapThen()
  expect(map.center).toEqual(testRoute.path[3])
})

it("lets the driver look around, until they tap locate me", () => {
  drag()
  gps(east(100))
  expect(map.center).toBe("elsewhere")
  fireEvent.click(screen.getByLabelText("Show my location"))
  gps(east(200))
  expect(map.center).toEqual(east(200))
})
