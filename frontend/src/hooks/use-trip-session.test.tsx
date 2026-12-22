import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Route } from "@/domain/route"
import type { Trip } from "@/domain/trip"
import type { TripService } from "@/services"
import { useTripSession } from "./use-trip-session"

const addressForStart = vi.fn()
vi.mock("@/lib/reverse-geocode", () => ({ addressForStart: (p: unknown) => addressForStart(p) }))

const here = { lat: 47.56, lng: -52.71 }
const stop = { label: "Avalon Mall", lat: 47.54, lng: -52.78 }
const route = {
  id: "r",
  origin: { label: "Current location", ...here },
  destination: stop,
  path: [],
  legs: [{ label: "Avalon Mall", distanceKm: 1, minutes: 2, stop, steps: [] }],
  totalKm: 1,
  totalMinutes: 2,
  source: "google",
} as Route

function setup() {
  const startTrip = vi.fn().mockResolvedValue({ id: "t", legIds: ["l"] })
  const service = { getDrivingRoute: vi.fn().mockResolvedValue(route), startTrip } as unknown as TripService
  const { result } = renderHook(() => useTripSession(service, () => {}, here))
  return { result, startTrip }
}

const savedFrom = (startTrip: ReturnType<typeof vi.fn>) => startTrip.mock.calls[0][0].request.from

beforeEach(() => {
  addressForStart.mockReset()
})

describe("a trip started from the current location (Mate chat)", () => {
  it("is saved with the address as the label, still marked gps", async () => {
    addressForStart.mockResolvedValue("123 Water St")
    const { result, startTrip } = setup()
    await act(async () => result.current.startTrip(route, null))
    await vi.waitFor(() => expect(startTrip).toHaveBeenCalled())
    expect(savedFrom(startTrip)).toMatchObject({ label: "123 Water St", gps: true, ...here })
  })

  it("keeps Current location when the lookup fails", async () => {
    addressForStart.mockResolvedValue(null)
    const { result, startTrip } = setup()
    await act(async () => result.current.startTrip(route, null))
    await vi.waitFor(() => expect(startTrip).toHaveBeenCalled())
    expect(savedFrom(startTrip)).toMatchObject({ label: "Current location", gps: true })
  })
})

describe("a trip Mate planned", () => {
  it("starts that trip, by its id", async () => {
    addressForStart.mockResolvedValue(null)
    const { result, startTrip } = setup()
    await act(async () => result.current.startTrip(route, null, "trip-1"))
    await vi.waitFor(() => expect(startTrip).toHaveBeenCalled())
    expect(startTrip.mock.calls[0][0].tripId).toBe("trip-1")
  })
})

describe("Repeat trip", () => {
  const gpsTrip = { id: "old", from: { label: "9 Old Rd", ...here, gps: true }, legs: route.legs, to: "Avalon Mall" } as unknown as Trip

  it("starts a GPS trip from the address where you are now", async () => {
    addressForStart.mockResolvedValue("123 Water St")
    const { result, startTrip } = setup()
    await act(() => result.current.repeatTrip(gpsTrip))
    await vi.waitFor(() => expect(startTrip).toHaveBeenCalled())
    expect(savedFrom(startTrip)).toMatchObject({ label: "123 Water St", gps: true })
  })

  it("falls back to Current location when the lookup fails", async () => {
    addressForStart.mockResolvedValue(null)
    const { result, startTrip } = setup()
    await act(() => result.current.repeatTrip(gpsTrip))
    await vi.waitFor(() => expect(startTrip).toHaveBeenCalled())
    expect(savedFrom(startTrip)).toMatchObject({ label: "Current location", gps: true })
  })

  it("starts a typed-start trip from its saved place without a lookup", async () => {
    const typed = { ...gpsTrip, from: { label: "Memorial University", lat: 47.57, lng: -52.73 } } as Trip
    const { result, startTrip } = setup()
    await act(() => result.current.repeatTrip(typed))
    await vi.waitFor(() => expect(startTrip).toHaveBeenCalled())
    expect(savedFrom(startTrip)).toMatchObject({ label: "Memorial University" })
    expect(addressForStart).not.toHaveBeenCalled()
  })
})
