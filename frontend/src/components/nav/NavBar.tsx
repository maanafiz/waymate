import { useState } from "react"
import { ChevronUp, Flag } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { RouteStep } from "@/lib/route"
import { cn } from "@/lib/utils"
import { formatDistance } from "./format"
import { StepTimeline } from "./StepTimeline"
import {
  formatClock,
  formatDuration,
  type Remaining,
} from "./tripProgress"

export interface NavBarProps {
  remaining: Remaining
  eta: Date
  steps: RouteStep[]
  currentIndex: number
  onEnd: () => void
  className?: string
}

/** Bottom bar of the driving screen: ETA, distance, steps and End trip. */
export function NavBar({
  remaining,
  eta,
  steps,
  currentIndex,
  onEnd,
  className,
}: NavBarProps) {
  const [showSteps, setShowSteps] = useState(false)
  const [confirming, setConfirming] = useState(false)

  return (
    <section
      aria-label="Trip progress"
      className={cn(
        "flex w-full flex-col gap-3 rounded-3xl bg-card p-4 text-card-foreground shadow-xl ring-1 ring-border md:max-w-[420px]",
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-lg leading-tight font-bold tabular-nums">
            {formatDuration(remaining.minutes)} · {remaining.km} km
          </p>
        </div>
        <span
          className="flex shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-accent px-3 py-1 text-sm font-semibold text-accent-foreground tabular-nums"
          title="Estimated arrival"
        >
          <Flag className="size-4" aria-hidden />
          <span className="sr-only">Arrive about </span>
          {formatClock(eta)}
        </span>
      </div>

      {showSteps && (
        <StepTimeline
          className="max-h-[30svh] overflow-y-auto rounded-2xl bg-background px-3 py-3 text-sm ring-1 ring-border"
          currentIndex={currentIndex}
          items={steps.map((s) => ({
            title: s.instruction,
            trailing:
              s.maneuver !== "arrive" ? formatDistance(s.distanceM) : undefined,
          }))}
        />
      )}

      {confirming ? (
        <div className="flex flex-col gap-2 rounded-2xl bg-red-50 p-3">
          <p className="text-sm font-semibold text-destructive">
            End this trip?
          </p>
          <p className="text-xs text-muted-foreground">
            It will be saved to your trip history.
          </p>
          <div className="mt-1 flex gap-2">
            <Button
              variant="outline"
              className="h-11 flex-1 rounded-2xl bg-card"
              onClick={() => setConfirming(false)}
            >
              Keep driving
            </Button>
            <Button
              className="h-11 flex-1 rounded-2xl bg-destructive text-white hover:bg-destructive/90"
              onClick={onEnd}
            >
              End trip
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="h-11 flex-1 rounded-2xl"
            aria-expanded={showSteps}
            onClick={() => setShowSteps((v) => !v)}
          >
            <ChevronUp
              className={cn("transition-transform", !showSteps && "rotate-180")}
            />
            Steps
          </Button>
          <Button
            variant="outline"
            className="h-11 flex-1 rounded-2xl border-destructive/30 text-destructive hover:bg-red-50 hover:text-destructive"
            onClick={() => setConfirming(true)}
          >
            <Flag /> End trip
          </Button>
        </div>
      )}
    </section>
  )
}
