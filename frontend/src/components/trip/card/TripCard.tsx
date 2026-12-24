import { useState } from "react"
import { RouteIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { StepTimeline } from "@/components/shared/StepTimeline"
import { TripSurface } from "@/components/shared/TripSurface"
import { fmtTime, fmtWhen, formatDuration } from "@/lib/format"
import { CURRENT_LOCATION, type RouteLeg } from "@/domain/trip"
import { useHasPassed } from "./use-has-passed"

export type TripCardLeg = Pick<RouteLeg, "label" | "distanceKm" | "minutes" | "plannedMinutes">

/** When the trip happens. Decides the wording, the circles and the red leave time. */
export type TripTiming =
  | { kind: "now" }
  | { kind: "scheduled"; leaveAt: Date }
  | { kind: "completed"; leftAt: Date }

export interface TripCardProps {
  title: string
  /** Where the trip starts; null means the current location. */
  from: string | null
  /** In order; the last leg ends at the destination. */
  legs: TripCardLeg[]
  timing: TripTiming
}

/**
 * The one trip view, shared by the Mate chat plan, the Add Trip confirmation
 * and Trip History details. Display only: screens pass in the trip, its title
 * and timing, and put their own buttons below the card. The card works out the
 * distance, the arrival time and the timeline.
 */
export function TripCard({ title, from, legs, timing }: TripCardProps) {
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
  // A planned trip arrives after its stays at the stops too; a finished one only shows when it left.
  const stopMinutes = done ? 0 : legs.reduce((s, l) => s + (l.plannedMinutes ?? 0), 0)
  const arriveAt = new Date(start.getTime() + (totalMinutes + stopMinutes) * 60000)
  const source = from ?? CURRENT_LOCATION
  // History already shows a finished trip's day.
  const fmt = done ? fmtTime : fmtWhen

  return (
    <TripSurface>
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 type-heading">{title}</h3>
        <Badge>
          <RouteIcon className="size-3" />
          {totalKm} km
        </Badge>
      </div>

      <StepTimeline
        className="mt-3"
        currentIndex={done ? legs.length + 1 : -1}
        items={[
          {
            title: source,
            trailing: (
              <span className={leaveMissed ? "font-semibold text-destructive" : "font-semibold text-primary"}>
                {done ? "left" : "leave"} {timing.kind === "now" ? "now" : fmt(start)}
              </span>
            ),
          },
          ...legs.map((leg, i) => ({
            title: leg.label,
            sub: `${leg.distanceKm} km · ${leg.minutes} min${leg.plannedMinutes !== undefined && i < legs.length - 1 ? ` · stay ${formatDuration(leg.plannedMinutes)}` : ""}`,
            trailing:
              i === legs.length - 1 ? (
                <span className="font-semibold text-primary">
                  {done ? "arrived" : "arrive"} {fmt(arriveAt)}
                </span>
              ) : undefined,
          })),
        ]}
      />
    </TripSurface>
  )
}
