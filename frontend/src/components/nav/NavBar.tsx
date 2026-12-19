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
          <p className="text-[10px] font-bold tracking-wider text-brand-amber uppercase">
            On your way
          </p>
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
        <ol className="max-h-[30svh] overflow-y-auto rounded-2xl bg-background px-3 py-3 text-sm ring-1 ring-border">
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
                      done ? "bg-muted-foreground/40" : "bg-border"
                    )}
                  />
                )}
                <span
                  aria-hidden
                  className={cn(
                    "relative mt-0.5 size-4 shrink-0 rounded-full border-2",
                    done
                      ? "border-muted-foreground/40 bg-muted-foreground/40"
                      : "border-muted-foreground/40 bg-background",
                    current &&
                      "border-primary ring-2 ring-primary/15 ring-offset-2 ring-offset-background"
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

      {confirming ? (
        <div className="flex flex-col gap-2 rounded-2xl bg-red-50 p-3">
          <p className="text-sm font-semibold text-destructive">
            End this trip?
          </p>
          <p className="text-xs text-muted-foreground">
            Your progress won't be saved.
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
