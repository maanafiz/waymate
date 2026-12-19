import { useState } from "react"
import { ChevronUp, Flag } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { RouteStep } from "@/lib/route"
import { cn } from "@/lib/utils"
import { formatDistance } from "./format"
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
  /** Shown under the ETA. Says where the estimate comes from. */
  footnote: string
  onEnd: () => void
  className?: string
}

/** Bottom bar of the driving screen: ETA, distance, steps and End trip. */
export function NavBar({
  remaining,
  eta,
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
        <ol className="max-h-[30svh] overflow-y-auto border-b border-border pb-2 text-sm">
          {steps.map((s, i) => {
            const done = i < currentIndex
            const current = i === currentIndex
            const last = i === steps.length - 1
            return (
              <li
                key={i}
                aria-current={current ? "step" : undefined}
                className="relative flex items-start gap-3 pb-3 last:pb-0"
              >
                {!last && (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute top-[18px] -bottom-0.5 left-[7px] w-0.5",
                      done ? "bg-primary" : "bg-muted-foreground/40"
                    )}
                  />
                )}
                <span
                  aria-hidden
                  className={cn(
                    "relative mt-0.5 size-4 shrink-0 rounded-full border-2 border-primary",
                    done ? "bg-primary" : "bg-card",
                    current && "ring-2 ring-primary/40 ring-offset-2 ring-offset-card"
                  )}
                />
                <span
                  className={cn(
                    "flex min-w-0 flex-1 items-center justify-between gap-3",
                    done && "text-muted-foreground",
                    current && "font-semibold"
                  )}
                >
                  <span className="min-w-0 truncate">{s.instruction}</span>
                  {s.maneuver !== "arrive" && (
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {formatDistance(s.distanceM)}
                    </span>
                  )}
                </span>
              </li>
            )
          })}
        </ol>
      )}

      <p className="text-base font-semibold tabular-nums">
        {formatDuration(remaining.minutes)} · {remaining.km} km ·{" "}
        <span className="font-medium">Arrive about {formatClock(eta)}</span>
      </p>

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
