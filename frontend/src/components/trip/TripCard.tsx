import { useState, type ReactNode } from "react"
import { RouteIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { StepTimeline } from "@/components/nav/StepTimeline"
import { CURRENT_LOCATION } from "./place"
import { fmtTime } from "./time"
import type { RouteLeg } from "./types"
import { useHasPassed } from "./use-has-passed"

export type TripCardLeg = Pick<RouteLeg, "label" | "distanceKm" | "minutes">

/** When the trip happens. Decides the wording, the circles and the red leave time. */
export type TripTiming =
  | { kind: "now" }
  | { kind: "scheduled"; leaveAt: Date }
  | { kind: "completed"; leftAt: Date }

export interface TripCardProps {
  title: string
  /** Small caption above the title, e.g. "Trip on Thu, Dec 17". */
  eyebrow?: string
  /** Where the trip starts; null means the current location. */
  from: string | null
  /** In order; the last leg ends at the destination. */
  legs: TripCardLeg[]
  timing: TripTiming
  /** Usually a <TripCardAction />. */
  footer?: ReactNode
}

/**
 * The one trip view, shared by the Mate chat plan, the Add Trip confirmation
 * and Trip History details. Screens pass in the trip, its title and timing;
 * the card works out the distance, the arrival time and the timeline.
 */
export function TripCard({
  title,
  eyebrow,
  from,
  legs,
  timing,
  footer,
}: TripCardProps) {
  const done = timing.kind === "completed"
  const [mountedAt] = useState(() => new Date())
  const start =
    timing.kind === "scheduled"
      ? timing.leaveAt
      : timing.kind === "completed"
        ? timing.leftAt
        : mountedAt
  // Only a scheduled trip can miss its leave time; "now" and past trips never do.
  const leaveMissed = useHasPassed(
    timing.kind === "scheduled" ? timing.leaveAt : null,
    mountedAt
  )

  const totalKm = Math.round(legs.reduce((s, l) => s + l.distanceKm, 0) * 10) / 10
  const totalMinutes = legs.reduce((s, l) => s + l.minutes, 0)
  const arriveAt = new Date(start.getTime() + totalMinutes * 60000)
  const source = from ?? CURRENT_LOCATION

  return (
    <div className="rounded-2xl bg-background p-3 ring-1 ring-border">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[10px] font-bold tracking-wider text-amber-800 uppercase">
              {eyebrow}
            </p>
          )}
          <h3 className="text-base font-semibold">{title}</h3>
        </div>
        <span className="flex shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-accent px-2.5 py-1 text-xs font-semibold text-amber-900">
          <RouteIcon className="size-3" />
          {totalKm} km
        </span>
      </div>

      <StepTimeline
        className="mt-3 text-xs"
        currentIndex={done ? legs.length + 1 : -1}
        items={[
          {
            title: source,
            trailing: (
              <b className={leaveMissed ? "text-destructive" : "text-primary"}>
                {done ? "left" : "leave"} {timing.kind === "now" ? "now" : fmtTime(start)}
              </b>
            ),
          },
          ...legs.map((leg, i) => ({
            title: leg.label,
            sub: `${leg.distanceKm} km · ${leg.minutes} min`,
            trailing:
              i === legs.length - 1 ? (
                <b className="text-primary">
                  {done ? "arrived" : "arrive"} {fmtTime(arriveAt)}
                </b>
              ) : undefined,
          })),
        ]}
      />

      {footer && <div className="mt-3">{footer}</div>}
    </div>
  )
}

/** The card's button, with an optional error line under it. */
export function TripCardAction({
  label,
  icon,
  disabled,
  error,
  onClick,
}: {
  label: string
  icon?: ReactNode
  disabled?: boolean
  /** Shown under the button when the action failed. */
  error?: string
  onClick: () => void
}) {
  return (
    <>
      <Button
        className="h-9 w-full rounded-xl"
        disabled={disabled}
        onClick={onClick}
      >
        {icon} {label}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-center text-xs text-destructive">
          {error}
        </p>
      )}
    </>
  )
}
