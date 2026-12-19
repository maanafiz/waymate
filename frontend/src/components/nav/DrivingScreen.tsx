import { useMemo, useState } from "react"

import type { Route } from "@/lib/route"
import { NavBanner } from "./NavBanner"
import { NavBar } from "./NavBar"
import { flattenSteps, remainingFrom } from "./tripProgress"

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
  const nextStep = steps[index + 1]

  const footnote = "(Estimation)"

  if (!step) return null

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between gap-3 p-3 pt-14 md:p-4 md:pt-16 [&>*]:pointer-events-auto">
      <div className="flex flex-col items-start gap-2">
        <NavBanner
          maneuver={step.maneuver}
          street={step.street}
          distanceM={step.distanceM}
        />
        {nextStep && (
          // Mock: tapping "Then" advances, until real movement drives the steps.
          <button
            type="button"
            onClick={() => setIndex((i) => i + 1)}
            className="rounded-full bg-card px-3 py-1.5 text-xs font-medium shadow-lg ring-1 ring-border"
          >
            Then {nextStep.instruction.charAt(0).toLowerCase()}
            {nextStep.instruction.slice(1)}
          </button>
        )}
      </div>
      <NavBar
        className="md:self-center"
        remaining={remaining}
        eta={eta}
        steps={steps}
        currentIndex={index}
        footnote={footnote}
        onEnd={onEnd}
      />
    </div>
  )
}
