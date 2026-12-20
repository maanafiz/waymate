import { useRef, useState } from "react"
import type { Route } from "@/domain/route"
import type { RoutePoint } from "@/domain/route"
import { CURRENT_LOCATION, type Trip, type TripRequest } from "@/domain/trip"
import type { LatLng } from "@/lib/geo"
import type { TripService } from "@/services"

/** A trip being driven, and where it started (null = current location). */
export interface DrivingTrip {
  route: Route
  from: RoutePoint | null
}

/**
 * Owns the route on the main map and the trip being driven: starting a trip,
 * previewing a past trip from History, repeating one, saving one when it ends.
 * `onStarted` runs when a trip starts (App closes the panel and resets the draft).
 */
export function useTripSession(service: TripService, onStarted: () => void, position: LatLng | null) {
  // The route on the map: what Mate suggested, a past trip, or the trip being driven.
  const [route, setRoute] = useState<Route | null>(null)
  const [driving, setDriving] = useState<DrivingTrip | null>(null)

  // True while the map is showing a past trip opened from History.
  const historyRoute = useRef(false)
  const historyReq = useRef(0)

  function clearHistoryRoute() {
    historyReq.current++
    if (historyRoute.current) {
      historyRoute.current = false
      setRoute(null)
    }
  }

  /**
   * The request for a past trip. A trip that started from the current location
   * starts from where you are now. Returns null when a place has no coordinates
   * or there is no GPS fix to start from.
   */
  function requestFor(t: Trip): TripRequest | null {
    const from = t.from ?? (position ? { label: CURRENT_LOCATION, ...position } : null)
    const points = t.legs.flatMap((l) => (l.stop ? [l.stop] : []))
    const to = points.at(-1)
    if (!from || !to || points.length !== t.legs.length) return null
    return { from, to, stops: points.slice(0, -1) }
  }

  async function showTripOnMap(t: Trip | null) {
    clearHistoryRoute()
    if (!t) return
    const req = historyReq.current
    const request = requestFor(t)
    if (!request) return // the panel still works; the map just stays as it was
    try {
      const r = await service.getDrivingRoute(request)
      // Ignore the answer if the user already left this trip.
      if (req !== historyReq.current) return
      historyRoute.current = true
      setRoute(r)
    } catch {
      // The panel still works without the route; the map just stays as it was.
    }
  }

  function startTrip(r: Route, from: RoutePoint | null) {
    historyReq.current++
    historyRoute.current = false
    setRoute(r)
    setDriving({ route: r, from })
    onStarted()
  }

  async function repeatTrip(t: Trip) {
    const request = requestFor(t)
    if (!request) throw new Error("This trip needs your location or its places' coordinates")
    const r = await service.getDrivingRoute(request)
    startTrip(r, t.from)
  }

  /** Called when driving ends, finished or not. */
  function saveTrip(startedAt: Date) {
    if (!driving) return
    const { route: d, from } = driving
    void service.saveTrip({
      id: crypto.randomUUID(),
      name: d.destination.label,
      date: startedAt.toLocaleDateString("en-CA"),
      km: d.totalKm,
      from,
      to: d.destination.label,
      legs: d.legs,
      departedAt: startedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
    })
  }

  function endDriving() {
    setDriving(null)
    setRoute(null)
  }

  return {
    route,
    setRoute,
    driving,
    startTrip,
    repeatTrip,
    showTripOnMap,
    clearHistoryRoute,
    saveTrip,
    endDriving,
  }
}
