import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { Route } from "@/domain/route"
import type { TripStatus } from "@/domain/trip"
import type { CurrentLocation } from "@/hooks/use-current-location"
import { DrivingMapControls } from "./DrivingMapControls"
import { NavBanner, type NavStatus } from "./NavBanner"
import { ArrivedCard } from "./ArrivedCard"
import { NavBar } from "./NavBar"
import { SimulateAlerts } from "./SimulateAlerts"
import { arrivedLegsBefore, flattenSteps, remainingWithStops } from "./tripProgress"

export interface DrivingScreenProps {
  route: Route
  /** The user's location, used by the map buttons and follow mode. */
  location: CurrentLocation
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
 * map. Mock UI: a "Next step" button stands in for real movement until the
 * simulator lands.
 */
export function DrivingScreen({ route, location, onFinish, onArrived, onReroute, onClose }: DrivingScreenProps) {
  const steps = useMemo(() => flattenSteps(route), [route])
  // The position is tied to its route: a new route (after a reroute) starts at its first step.
  const [progress, setProgress] = useState({ route, index: 0 })
  const index = progress.route === route ? progress.index : 0
  const setIndex = (next: number) => setProgress({ route, index: next })
  // Frozen at the start of the trip so the clock doesn't make the ETA wobble.
  const [startedAt] = useState(() => new Date())
  // Mock: alert state forced by the Simulation buttons.
  const [status, setStatus] = useState<NavStatus>("ok")

  // Always call the latest callbacks and values without restarting effects when they change.
  const latest = useRef({ onFinish, onArrived, onReroute, onClose, steps, index })
  useEffect(() => {
    latest.current = { onFinish, onArrived, onReroute, onClose, steps, index }
  })

  // Mock flow: off route -> rerouting after about 2s.
  useEffect(() => {
    if (status !== "off-route") return
    const t = setTimeout(() => setStatus("rerouting"), 2000)
    return () => clearTimeout(t)
  }, [status])

  // Rerouting asks for a new route; the old one stays on screen until it arrives.
  useEffect(() => {
    if (status !== "rerouting") return
    let live = true
    const { onReroute: reroute, steps: all, index: i } = latest.current
    reroute(arrivedLegsBefore(all, i)).then(
      () => live && setStatus("ok"),
      () => live && setStatus("reroute-failed"),
    )
    return () => {
      live = false
    }
  }, [status])

  const step = steps[Math.min(index, steps.length - 1)]
  // Planned stays at the stops ahead count too, so the arrival time is the real one.
  const remaining = remainingWithStops(route, steps, index)
  const eta = new Date(startedAt.getTime() + remaining.minutes * 60000)
  const nextStep = steps[index + 1]

  const arrived = step?.maneuver === "arrive" && index >= steps.length - 1
  const finished = useRef(false)
  const finish = useCallback((status: TripStatus) => {
    if (finished.current) return
    finished.current = true
    latest.current.onFinish(status)
  }, [])

  // Arriving completes the trip, then the screen closes by itself.
  useEffect(() => {
    if (!arrived) return
    latest.current.onArrived(arrivedLegsBefore(latest.current.steps, latest.current.index))
    finish("completed")
    const t = setTimeout(() => latest.current.onClose(), 5000)
    return () => clearTimeout(t)
  }, [arrived, finish])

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

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between gap-3 p-3 pt-14 md:p-4 md:pt-16 [&>*]:pointer-events-auto">
      <div className="flex flex-col items-start gap-2">
        <NavBanner
          maneuver={step.maneuver}
          street={step.street}
          distanceM={step.distanceM}
          status={status}
        />
        {nextStep && (
          // Mock: tapping "Then" advances, until real movement drives the steps.
          <button
            type="button"
            onClick={() => {
              if (step.maneuver === "arrive") onArrived(arrivedLegsBefore(steps, index))
              setIndex(index + 1)
              setStatus("ok")
            }}
            className="rounded-full bg-card px-3 py-1.5 type-meta font-medium shadow-lg ring-1 ring-border"
          >
            Then {nextStep.instruction.charAt(0).toLowerCase()}
            {nextStep.instruction.slice(1)}
          </button>
        )}
        <SimulateAlerts status={status} onChange={setStatus} />
      </div>
      <DrivingMapControls
        position={location.position}
        status={location.status}
        request={location.request}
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
