import type { ReactNode } from "react"
import { RouteIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { StepTimeline, type TimelineItem } from "@/components/nav/StepTimeline"

export interface TripCardProps {
  /** Small amber label above the title (optional), e.g. a date. */
  eyebrow?: string
  /** Omit when the surrounding screen already shows the title (e.g. a panel header). */
  title?: string
  distanceKm: number
  items: TimelineItem[]
  /** Timeline progress: -1 = planned (all hollow), items.length = finished (all filled). */
  currentIndex: number
  /** A line between the timeline and the button, e.g. "On time". */
  note?: ReactNode
  /** Extra control after the distance tag, e.g. a delete button. */
  headerExtra?: ReactNode
  actionLabel: string
  actionIcon?: ReactNode
  actionDisabled?: boolean
  onAction: () => void
  /** Shown under the button when the action failed. */
  actionError?: string
}

/**
 * The one trip view: Mate chat plan, Add Trip confirmation and Trip History
 * details all render this card.
 */
export function TripCard({
  eyebrow,
  title,
  distanceKm,
  items,
  currentIndex,
  note,
  headerExtra,
  actionLabel,
  actionIcon,
  actionDisabled,
  onAction,
  actionError,
}: TripCardProps) {
  return (
    <div className="rounded-2xl bg-background p-3 ring-1 ring-border">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[10px] font-bold tracking-wider text-amber-800 uppercase">
              {eyebrow}
            </p>
          )}
          {title && <h3 className="text-base font-semibold">{title}</h3>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="flex items-center gap-1 rounded-full border border-amber-300 bg-accent px-2.5 py-1 text-xs font-semibold text-amber-900">
            <RouteIcon className="size-3" />
            {distanceKm} km
          </span>
          {headerExtra}
        </div>
      </div>

      <StepTimeline className="mt-3 text-xs" currentIndex={currentIndex} items={items} />

      {note}

      <Button
        className="mt-3 h-9 w-full rounded-xl"
        disabled={actionDisabled}
        onClick={onAction}
      >
        {actionIcon} {actionLabel}
      </Button>
      {actionError && (
        <p role="alert" className="mt-2 text-center text-xs text-destructive">
          {actionError}
        </p>
      )}
    </div>
  )
}
