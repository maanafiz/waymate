import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { Route } from "@/domain/route"
import type { CurrentLocation } from "@/hooks/use-current-location"
import { DrivingMapControls } from "./DrivingMapControls"
import { NavBanner, type NavStatus } from "./NavBanner"
import { ArrivedCard } from "./ArrivedCard"
import { NavBar } from "./NavBar"
import { SimulateAlerts } from "./SimulateAlerts"
import { flattenSteps, remainingFrom } from "./tripProgress"

export interface DrivingScreenProps {
  route: Route
  /** The user's location, used by the map buttons and follow mode. */
  location: CurrentLocation
  /** Save the trip to history. Called once, on arrival or when ended early. */
  onSave: (startedAt: Date) => void
  /** Close the driving screen. */
  onClose: () => void
}

/**
 * The driving screen: next-turn banner on top, trip bar at the bottom, over the
 * map. Mock UI: a "Next step" button stands in for real movement until the
 * simulator lands.
 */
export function DrivingScreen({ route, location, onSave, onClose }: DrivingScreenProps) {
  const steps = useMemo(() => flattenSteps(route), [route])
  const [index, setIndex] = useState(0)
  // Frozen at the start of the trip so the clock doesn't make the ETA wobble.
  const [startedAt] = useState(() => new Date())
  // Mock: alert state forced by the Simulation buttons.
  const [status, setStatus] = useState<NavStatus>("ok")

  // Mock flow: off route -> rerouting -> normal, about 2s each.
  useEffect(() => {
    if (status !== "off-route" && status !== "rerouting") return
    const t = setTimeout(
      () => setStatus(status === "off-route" ? "rerouting" : "ok"),
      2000
    )
    return () => clearTimeout(t)
  }, [status])

  const step = steps[Math.min(index, steps.length - 1)]
  const remaining = remainingFrom(steps, index)
  const eta = new Date(startedAt.getTime() + remaining.minutes * 60000)
  const nextStep = steps[index + 1]

  const arrived = step?.maneuver === "arrive" && index >= steps.length - 1
  const saved = useRef(false)
  // Always call the latest callbacks without restarting the arrival timer when they change.
  const latest = useRef({ onSave, onClose })
  useEffect(() => {
    latest.current = { onSave, onClose }
  })
  const save = useCallback(() => {
    if (saved.current) return
    saved.current = true
    latest.current.onSave(startedAt)
  }, [startedAt])

  // Arriving saves the trip, then the screen closes by itself.
  useEffect(() => {
    if (!arrived) return
    save()
    const t = setTimeout(() => latest.current.onClose(), 5000)
    return () => clearTimeout(t)
  }, [arrived, save])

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
              setIndex((i) => i + 1)
              setStatus("ok")
            }}
            className="rounded-full bg-card px-3 py-1.5 text-xs font-medium shadow-lg ring-1 ring-border"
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
          save()
          onClose()
        }}
      />
    </div>
  )
}
