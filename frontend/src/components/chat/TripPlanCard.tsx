import { FlagIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PlaceBadge, type PlaceKind } from "@/components/route/PlaceBadge"
import type { TripPlan } from "./types"

/** One place on the plan, joined to its neighbours by a vertical line. */
function TimelineRow({
  kind,
  label,
  note,
  first,
  last,
}: {
  kind: PlaceKind
  label: string
  note?: React.ReactNode
  first?: boolean
  last?: boolean
}) {
  return (
    <li className="relative flex items-center gap-3 py-1">
      {/* Connector: runs through the badge centre, trimmed at the first and last row. */}
      <span
        aria-hidden
        className={`absolute left-[13px] w-0.5 bg-brand-amber/40 ${first ? "top-1/2" : "top-0"} ${last ? "bottom-1/2" : "bottom-0"}`}
      />
      <span className="relative flex w-7 shrink-0 justify-center">
        <PlaceBadge kind={kind} label={label} />
      </span>
      <div className="flex flex-1 items-center justify-between gap-2">
        <span>{label}</span>
        {note}
      </div>
    </li>
  )
}

interface TripPlanCardProps {
  plan: TripPlan
  /** Opens the driving screen (wired in App). */
  onStartTrip?: (plan: TripPlan) => void
}

export function TripPlanCard({ plan, onStartTrip }: TripPlanCardProps) {
  return (
    <div className="rounded-2xl bg-background p-3 ring-1 ring-border">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[9px] font-semibold tracking-wider text-brand-amber uppercase">
            Trip plan
          </p>
          <h3 className="text-base font-semibold">{plan.destination}</h3>
        </div>
        <span className="flex items-center gap-1 rounded-full bg-accent px-2 py-1 text-[11px] font-medium text-accent-foreground">
          <FlagIcon className="size-3" />
          {plan.arriveAt}
        </span>
      </div>

      <ol className="mt-3 text-xs">
        <TimelineRow kind="start" label={plan.route.origin.label} first />
        {plan.route.legs.map((leg, i) => {
          const last = i === plan.route.legs.length - 1
          return (
            <TimelineRow
              key={`${leg.label}-${i}`}
              kind={last ? "destination" : "stop"}
              label={leg.label}
              last={last}
              note={
                last ? (
                  <span className="font-semibold text-primary">
                    arrive {plan.arriveAt}
                  </span>
                ) : (
                  <span className="text-muted-foreground">{leg.minutes} min</span>
                )
              }
            />
          )
        })}
      </ol>

      <div className="mt-3 flex gap-2">
        <Button
          className="h-9 flex-1 rounded-xl"
          onClick={() => onStartTrip?.(plan)}
        >
          Start trip
        </Button>
      </div>
    </div>
  )
}
