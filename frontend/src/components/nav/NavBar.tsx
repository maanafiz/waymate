import { useState } from "react"
import { ChevronUp, Flag } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { RouteStep } from "@/lib/route"
import { cn } from "@/lib/utils"
import { formatDistance } from "./format"
import {
  formatClock,
  formatDuration,
  type ArriveByNote,
  type Remaining,
} from "./tripProgress"

export interface NavBarProps {
  remaining: Remaining
  eta: Date
  note: ArriveByNote | null
  steps: RouteStep[]
  currentIndex: number
  /** Shown under the ETA. Says where the estimate comes from. */
  footnote: string
  onEnd: () => void
  className?: string
}

const NOTE_TONE = {
  late: "text-brand-amber",
  early: "text-primary",
  "on-track": "text-primary",
} as const

/** Bottom bar of the driving screen: ETA, distance, steps and End trip. */
export function NavBar({
  remaining,
  eta,
  note,
  steps,
  currentIndex,
  footnote,
  onEnd,
  className,
}: NavBarProps) {
  const [showSteps, setShowSteps] = useState(false)
  const [confirming, setConfirming] = useState(false)

  return (
    <section
      aria-label="Trip progress"
      className={cn(
        "flex w-full flex-col gap-2 rounded-3xl bg-card px-4 py-3 text-card-foreground shadow-xl ring-1 ring-border md:max-w-[420px]",
        className
      )}
    >
      {showSteps && (
        <ol className="max-h-[30svh] space-y-1 overflow-y-auto border-b border-border pb-2 text-sm">
          {steps.map((s, i) => (
            <li
              key={i}
              className={cn(
                "flex items-center justify-between gap-3 rounded-lg px-2 py-1",
                i === currentIndex && "bg-accent font-medium",
                i < currentIndex && "text-muted-foreground line-through"
              )}
            >
              <span className="min-w-0 truncate">{s.instruction}</span>
              {s.maneuver !== "arrive" && (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatDistance(s.distanceM)}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}

      <p className="text-base font-semibold tabular-nums">
        {formatDuration(remaining.minutes)} · {remaining.km} km ·{" "}
        <span className="font-medium">Arrive about {formatClock(eta)}</span>
      </p>

      {note && (
        <p className={cn("text-sm font-medium", NOTE_TONE[note.kind])}>
          {note.text}
        </p>
      )}
      <p className="text-[11px] text-muted-foreground">{footnote}</p>

      {confirming ? (
        <div className="flex flex-col gap-2 pt-1">
          <p className="text-sm font-medium">
            End this trip? Your progress won't be saved.
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="h-11 flex-1 rounded-2xl"
              onClick={() => setConfirming(false)}
            >
              Keep driving
            </Button>
            <Button
              variant="destructive"
              className="h-11 flex-1 rounded-2xl"
              onClick={onEnd}
            >
              End trip
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2 pt-1">
          <Button
            variant="outline"
            className="h-11 flex-1 rounded-2xl"
            aria-expanded={showSteps}
            onClick={() => setShowSteps((v) => !v)}
          >
            <ChevronUp
              className={cn("transition-transform", showSteps && "rotate-180")}
            />
            Steps
          </Button>
          <Button
            variant="destructive"
            className="h-11 flex-1 rounded-2xl"
            onClick={() => setConfirming(true)}
          >
            <Flag /> End trip
          </Button>
        </div>
      )}
    </section>
  )
}
