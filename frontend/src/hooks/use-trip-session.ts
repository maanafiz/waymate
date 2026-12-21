import { useRef, useState } from "react"
import type { Route } from "@/domain/route"
import type { RoutePoint } from "@/domain/route"
import { toast } from "sonner"
import { CURRENT_LOCATION, type Trip, type TripRequest, type TripStatus } from "@/domain/trip"
import type { LatLng } from "@/lib/geo"
import { addressForStart } from "@/lib/reverse-geocode"
import type { SavedTrip, TripService } from "@/services"

/** A trip being driven, and where it started (null = unknown, treated as the current location). */
export interface DrivingTrip {
  route: Route
  from: RoutePoint | null
}

/** The request that makes this route again (used to save the trip), or null if a stop has no coordinates. */
function requestFromRoute(r: Route, from: RoutePoint | null): TripRequest | null {
  const points = r.legs.flatMap((l) => (l.stop ? [l.stop] : []))
  if (points.length !== r.legs.length) return null
  return {
    from: from ?? { ...r.origin, label: CURRENT_LOCATION, gps: true },
    stops: points.slice(0, -1),
    to: r.destination,
    arriveBy: r.arriveBy,
  }
}

/** A trip being saved: made at the start of the drive, and made again if that failed. */
interface Saving {
  create: () => Promise<SavedTrip>
  promise?: Promise<SavedTrip>
}

/**
 * Owns the route on the main map and the trip being driven: starting a trip
 * (which saves it), previewing a past trip from History, repeating one,
 * recording stops reached, rerouting and ending it.
 * `onStarted` runs when a trip starts (App closes the panel and resets the draft).
 */
export function useTripSession(service: TripService, onStarted: () => void, position: LatLng | null) {
  // The route on the map: what Mate suggested, a past trip, or the trip being driven.
  const [route, setRoute] = useState<Route | null>(null)
  const [driving, setDriving] = useState<DrivingTrip | null>(null)

  // True while the map is showing a past trip opened from History.
  const historyRoute = useRef(false)
  const historyReq = useRef(0)

  // The server copy of the trip being driven, if the route had coordinates to save.
  const saving = useRef<Saving | null>(null)
  // Calls about the trip go one at a time, in order (an arrival before "completed").
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const enqueue = <T,>(op: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(op, op)
    queue.current = next.catch(() => {})
    return next
  }

  /** The saved trip; a failed save is tried again by the next call that needs it. */
  function saved(): Promise<SavedTrip> | null {
    const s = saving.current
    if (!s) return null
    s.promise ??= s.create().catch((e) => {
      s.promise = undefined
      throw e
    })
    return s.promise
  }

  function clearHistoryRoute() {
    historyReq.current++
    if (historyRoute.current) {
      historyRoute.current = false
      setRoute(null)
    }
  }

  /**
   * The request for a past trip. A trip that started from GPS (or has no known
   * start) starts from where you are now, and one that started at a picked place
   * starts there. Returns null when a place has no coordinates
   * or there is no GPS fix to start from.
   */
  function requestFor(t: Trip): TripRequest | null {
    const from = !t.from || t.from.gps ? (position ? { label: CURRENT_LOCATION, ...position, gps: true } : null) : t.from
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

  /** `from` is where the trip starts; null means the current location. */
  function startTrip(r: Route, from: RoutePoint | null) {
    historyReq.current++
    historyRoute.current = false
    setRoute(r)
    setDriving({ route: r, from })
    onStarted()

    // Save the trip now, so it survives a crash. The same id is reused on every retry.
    const request = requestFromRoute(r, from)
    const startedAt = new Date()
    const clientRequestId = crypto.randomUUID()
    // A start with no address yet (null = current location) looks it up, once, without holding up the drive.
    const address = request && !from ? addressForStart(request.from) : null
    saving.current = request && {
      create: async () => {
        const label = await address
        return service.startTrip({
          clientRequestId,
          request: label ? { ...request, from: { ...request.from, label } } : request,
          route: r,
          name: r.destination.label,
          date: startedAt.toLocaleDateString("en-CA"),
          departedAt: startedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
        })
      },
    }
    saved()?.catch(() => toast.error("Couldn't save this trip. We'll try again."))
  }

  async function repeatTrip(t: Trip) {
    const request = requestFor(t)
    if (!request) throw new Error("This trip needs your location or its places' coordinates")
    // A GPS start gets the address of where you are now, looked up while the route is worked out.
    const [r, address] = await Promise.all([
      service.getDrivingRoute(request),
      request.from.gps ? addressForStart(request.from) : null,
    ])
    startTrip(r, address ? { ...request.from, label: address } : request.from)
  }

  /** The driver reached stop `legIndex` (the last one is the destination). Best effort. */
  function arrived(legIndex: number) {
    const p = saved()
    if (!p) return
    void enqueue(async () => {
      const trip = await p
      const legId = trip.legIds[legIndex]
      if (legId) await service.markArrived(trip.id, legId)
    }).catch(() => {})
  }

  /** Called once when driving ends. */
  function finishTrip(status: TripStatus) {
    const p = saved()
    if (!p) return
    void enqueue(async () => service.endTrip((await p).id, status)).catch(() =>
      toast.error("Couldn't update this trip in your history."),
    )
  }

  /**
   * Route again from the current position through the stops not reached yet.
   * The old route stays on screen until the new one arrives; a failure rejects.
   */
  async function reroute(arrivedLegs: number) {
    if (!driving || !position) throw new Error("No position to reroute from")
    const stops = driving.route.legs.slice(arrivedLegs).flatMap((l) => (l.stop ? [l.stop] : []))
    const to = stops.at(-1)
    if (!to) throw new Error("Nothing left to reroute to")
    const request: TripRequest = {
      // The trip keeps the address it started from; a typed start becomes "Current location".
      from: { label: driving.from?.gps ? driving.from.label : CURRENT_LOCATION, ...position, gps: true },
      stops: stops.slice(0, -1),
      to,
      arriveBy: driving.route.arriveBy,
    }
    // A trip that never got saved is rerouted without the server storing it.
    const trip = await saved()?.catch(() => null)
    let next: Route
    if (trip) {
      const result = await enqueue(() => service.rerouteTrip(trip.id, request))
      next = result.route
      // The new route has new leg ids.
      if (saving.current) saving.current.promise = Promise.resolve(result.trip)
    } else {
      next = await service.getDrivingRoute(request)
    }
    setRoute(next)
    setDriving({ route: next, from: request.from })
  }

  function endDriving() {
    saving.current = null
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
    arrived,
    finishTrip,
    reroute,
    endDriving,
  }
}
