import { useCallback, useEffect, useRef, useState } from "react"
import { SatelliteDish } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { Route } from "@/domain/route"
import type { TripStatus } from "@/domain/trip"
import type { CurrentLocation } from "@/hooks/use-current-location"
import { useWakeLock } from "@/hooks/use-wake-lock"
import type { LatLng } from "@/lib/geo"
import { DrivingMapControls } from "./DrivingMapControls"
import { NavBanner, type NavStatus } from "./NavBanner"
import { ArrivedCard } from "./ArrivedCard"
import { NavBar } from "./NavBar"
import { OFF_ROUTE_FIXES, stepLeft } from "./routeTracking"
import { SimulateAlerts } from "./SimulateAlerts"
import { arrivedLegsBefore, isAtStart, positionAtStep, remainingWithStops } from "./tripProgress"
import { useRouteProgress } from "./use-route-progress"

/** How long "You've left the route" shows before a new route is asked for. */
const OFF_ROUTE_NOTICE_MS = 2_000
/** The least time between two reroutes, so a bad patch of GPS can't keep calling the route service. */
const REROUTE_WAIT_MS = 30_000

export interface DrivingScreenProps {
  route: Route
  /** The user's location: it drives the steps, the map buttons and follow mode. */
  location: CurrentLocation
  /** True while `location` is a simulated position, not the device's GPS. */
  simulated: boolean
  /** Mock: put the user at this position instead of the device's GPS. */
  onSimulate: (position: LatLng) => void
  /** The drive is over: once, "completed" on arrival or "cancelled" when ended early. */
  onFinish: (status: TripStatus) => void
  /** The driver reached stop number `legIndex` (0-based; the last one is the destination). */
  onArrived: (legIndex: number) => void
  /**
   * Get a new route from here, given how many legs are already done. Rejects
   * when the route service fails; the old route then stays.
   */
  onReroute: (arrivedLegs: number) => Promise<void>
  /** Close the driving screen. */
  onClose: () => void
}

/**
 * The driving screen: next-turn banner on top, trip bar at the bottom, over the
 * map. The device's GPS moves it along the route. Mock: tapping "Then" stands in
 * for real movement and moves the user to where the next step starts; from then
 * on the GPS is not followed.
 */
export function DrivingScreen({ route, location, simulated, onSimulate, onFinish, onArrived, onReroute, onClose }: DrivingScreenProps) {
  useWakeLock()
  const { position, accuracy, fixedAt } = location
  const { track, progress, skipToNextStep } = useRouteProgress(
    route,
    position && !simulated ? { position, accuracy, at: fixedAt } : null,
  )
  const { steps } = track
  const { index } = progress
  const [startedAt] = useState(() => Date.now())
  // Set by the rerouting flow, or forced by the Simulation buttons.
  const [forced, setStatus] = useState<NavStatus>("ok")
  const offRoute = !simulated && progress.offFixes >= OFF_ROUTE_FIXES
  const status = forced === "ok" && offRoute ? "off-route" : forced
  // The map stays on the user until they drag it.
  const [follow, setFollow] = useState(true)
  const lastReroute = useRef(-Infinity)

  // Always call the latest callbacks and values without restarting effects when they change.
  const latest = useRef({ onFinish, onArrived, onReroute, onClose, steps, index })
  useEffect(() => {
    latest.current = { onFinish, onArrived, onReroute, onClose, steps, index }
  })

  // Off route: say so, then reroute. Cancelled if the driver comes back to the route first.
  useEffect(() => {
    if (status !== "off-route") return
    // The Simulation button shows the flow at once; only the GPS has to wait.
    const wait = forced === "off-route" ? OFF_ROUTE_NOTICE_MS : Math.max(OFF_ROUTE_NOTICE_MS, lastReroute.current + REROUTE_WAIT_MS - Date.now())
    const t = setTimeout(() => setStatus("rerouting"), wait)
    return () => clearTimeout(t)
  }, [status, forced])

  // A failed reroute is tried again after the wait, if the driver is still off the route.
  useEffect(() => {
    if (status !== "reroute-failed") return
    const t = setTimeout(() => setStatus("ok"), REROUTE_WAIT_MS)
    return () => clearTimeout(t)
  }, [status])

  // Rerouting asks for a new route; the old one stays on screen until it arrives.
  useEffect(() => {
    if (status !== "rerouting") return
    let live = true
    const { onReroute: reroute, steps: all, index: i } = latest.current
    lastReroute.current = Date.now()
    // A stop the driver is at now is done too.
    reroute(arrivedLegsBefore(all, i + 1)).then(
      () => live && setStatus("ok"),
      () => live && setStatus("reroute-failed"),
    )
    return () => {
      live = false
    }
  }, [status])

  const arrived = steps.length > 0 && index >= steps.length - 1
  const finished = useRef(false)
  const finish = useCallback((status: TripStatus) => {
    if (finished.current) return
    finished.current = true
    latest.current.onFinish(status)
  }, [])

  // Report each stop once, when it is reached. Reaching the last one completes the trip.
  const reported = useRef({ steps, index: 0 })
  useEffect(() => {
    if (reported.current.steps !== steps) reported.current = { steps, index: 0 }
    for (let i = reported.current.index + 1; i <= index; i++) {
      if (steps[i].maneuver === "arrive") latest.current.onArrived(arrivedLegsBefore(steps, i))
    }
    reported.current.index = Math.max(reported.current.index, index)
    if (arrived) finish("completed")
  }, [steps, index, arrived, finish])

  // The screen closes by itself after arriving.
  useEffect(() => {
    if (!arrived) return
    const t = setTimeout(() => latest.current.onClose(), 5000)
    return () => clearTimeout(t)
  }, [arrived])

  const step = steps[index]
  if (!step) return null
  if (arrived)
    return (
      <ArrivedCard
        destination={route.destination.label}
        km={route.totalKm}
        minutes={route.totalMinutes}
        stops={route.legs.length - 1}
        onDone={onClose}
      />
    )

  const left = stepLeft(track, progress)
  // Planned stays at the stops ahead count too, so the arrival time is the real one.
  const remaining = remainingWithStops(route, steps, index, left)
  const eta = new Date((progress.at ?? startedAt) + remaining.minutes * 60000)
  // A step starts with its turn, so the turn ahead is the next step's. At a stop, it is the stop itself.
  const atStop = step.maneuver === "arrive"
  const aheadIndex = atStop ? index : index + 1
  const ahead = steps[aheadIndex]
  const then = steps[aheadIndex + 1]
  const stopName = route.legs[arrivedLegsBefore(steps, aheadIndex)]?.stop?.label

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between gap-3 p-3 pt-14 md:p-4 md:pt-16 [&>*]:pointer-events-auto">
      <div className="flex flex-col items-start gap-2">
        <NavBanner
          maneuver={ahead.maneuver}
          street={ahead.maneuver === "arrive" ? stopName : ahead.street}
          distanceM={step.distanceM * left}
          arrived={atStop}
          status={status}
        />
        {/* Mock: tapping drives to the end of this step. */}
        <button
          type="button"
          onClick={() => {
            skipToNextStep()
            const next = positionAtStep(route, steps[index + 1])
            // A copy, so the map comes back even when the next step starts at the same place (after a stop).
            if (next) onSimulate({ ...next })
            setFollow(true)
            setStatus("ok")
          }}
          className="flex items-center gap-2 rounded-full bg-card px-3 py-1.5 text-left type-meta font-medium shadow-lg ring-1 ring-border"
        >
          <span>
            {then ? `Then ${then.instruction.charAt(0).toLowerCase()}${then.instruction.slice(1)}` : "Arrive"}
          </span>
          <Badge>Demo</Badge>
        </button>
        {simulated && (
          <Badge className="shadow-lg">
            <SatelliteDish className="size-4" aria-hidden /> Simulated GPS
          </Badge>
        )}
        <SimulateAlerts status={status} onChange={setStatus} />
      </div>
      <DrivingMapControls
        position={location.position}
        status={location.status}
        request={location.request}
        onRoute={progress.joined || isAtStart(route, position)}
        follow={follow}
        onFollowChange={setFollow}
      />
      <NavBar
        className="md:self-center"
        remaining={remaining}
        eta={eta}
        steps={steps}
        currentIndex={index}
        onEnd={() => {
          finish("cancelled")
          onClose()
        }}
      />
    </div>
  )
}
