import type { ReactNode } from "react"
import { RouteIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { StepTimeline } from "@/components/nav/StepTimeline"
import { fmtTime, minuteOf } from "./time"
import type { RouteLeg } from "./types"
import { useNow } from "./use-now"

const CURRENT_LOCATION = "Current location"

export type TripCardLeg = Pick<RouteLeg, "label" | "distanceKm" | "minutes">

export interface TripCardAction {
  label: string
  icon?: ReactNode
  disabled?: boolean
  /** Shown under the button when the action failed. */
  error?: string
  onClick: () => void
}

export interface TripCardProps {
  /** Where the trip starts; null means the current location. */
  from: string | null
  /** In order; the last leg ends at the destination. */
  legs: TripCardLeg[]
  totalKm: number
  /** When the trip leaves (planned) or left (completed). */
  departAt: Date
  /** "planned": hollow circles, "leave / arrive". "completed": filled circles, "left / arrived". */
  status: "planned" | "completed"
  /** Small label above the title, e.g. a date. */
  eyebrow?: string
  /** Hide the "source to destination" title when the screen around it already shows it. */
  hideTitle?: boolean
  /** A line between the timeline and the button, e.g. "On time". */
  note?: ReactNode
  action: TripCardAction
}

/**
 * The one trip view, shared by the Mate chat plan, the Add Trip confirmation
 * and Trip History details. Screens pass in the trip; the card builds the
 * title, the timeline, the times and the progress state itself.
 */
export function TripCard({
  from,
  legs,
  totalKm,
  departAt,
  status,
  eyebrow,
  hideTitle,
  note,
  action,
}: TripCardProps) {
  const done = status === "completed"
  const now = useNow(!done)
  // A planned trip whose leave time has already passed.
  const leaveMissed = !done && minuteOf(departAt) < minuteOf(now)
  const source = from ?? CURRENT_LOCATION
  const totalMinutes = legs.reduce((s, l) => s + l.minutes, 0)
  const arriveAt = new Date(departAt.getTime() + totalMinutes * 60000)

  return (
    <div className="rounded-2xl bg-background p-3 ring-1 ring-border">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[10px] font-bold tracking-wider text-amber-800 uppercase">
              {eyebrow}
            </p>
          )}
          {!hideTitle && (
            <h3 className="text-base font-semibold">
              {source} to {legs.at(-1)?.label}
            </h3>
          )}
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
                {done ? "left" : "leave"} {fmtTime(departAt)}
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

      {note}

      <Button
        className="mt-3 h-9 w-full rounded-xl"
        disabled={action.disabled}
        onClick={action.onClick}
      >
        {action.icon} {action.label}
      </Button>
      {action.error && (
        <p role="alert" className="mt-2 text-center text-xs text-destructive">
          {action.error}
        </p>
      )}
    </div>
  )
}
