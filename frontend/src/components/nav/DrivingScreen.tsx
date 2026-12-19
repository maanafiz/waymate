import { useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import type { Route } from "@/lib/route"
import { NavBanner } from "./NavBanner"
import { NavBar } from "./NavBar"
import { arriveByNote, flattenSteps, remainingFrom } from "./tripProgress"

export interface DrivingScreenProps {
  route: Route
  onEnd: () => void
}

/**
 * The driving screen: next-turn banner on top, trip bar at the bottom, over the
 * map. Mock UI: a "Next step" button stands in for real movement until the
 * simulator lands.
 */
export function DrivingScreen({ route, onEnd }: DrivingScreenProps) {
  const steps = useMemo(() => flattenSteps(route), [route])
  const [index, setIndex] = useState(0)
  // Frozen at the start of the trip so the clock doesn't make the ETA wobble.
  const [startedAt] = useState(() => new Date())

  const step = steps[Math.min(index, steps.length - 1)]
  const remaining = remainingFrom(steps, index)
  const eta = new Date(startedAt.getTime() + remaining.minutes * 60000)
  const note = arriveByNote(eta, route.arriveBy, startedAt)
  const atEnd = index >= steps.length - 1

  // The mock route is not from Google, so don't say it is.
  const footnote =
    route.source === "mock"
      ? "Estimated route time. Not guaranteed."
      : "Estimated by Google Routes. Not guaranteed."

  if (!step) return null

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between gap-3 p-3 pt-14 md:p-4 md:pt-16 [&>*]:pointer-events-auto">
      <div className="flex flex-col items-start gap-2">
        <NavBanner
          maneuver={step.maneuver}
          street={step.street}
          distanceM={step.distanceM}
        />
        <Button
          variant="outline"
          size="sm"
          className="rounded-full bg-card shadow-lg"
          disabled={atEnd}
          onClick={() => setIndex((i) => i + 1)}
        >
          Next step (mock)
        </Button>
      </div>
      <NavBar
        className="md:self-center"
        remaining={remaining}
        eta={eta}
        note={note}
        steps={steps}
        currentIndex={index}
        footnote={footnote}
        onEnd={onEnd}
      />
    </div>
  )
}
