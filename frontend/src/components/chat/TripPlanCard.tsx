import { FlagIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { TripPlan } from "./types"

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

      <ul className="mt-3 space-y-1.5 text-xs">
        {plan.route.legs.map((leg, i) => {
          const last = i === plan.route.legs.length - 1
          return (
            <li key={leg.label} className="flex items-center gap-2">
              <span
                aria-hidden
                className="size-1.5 shrink-0 rounded-full bg-brand-amber"
              />
              <span className="flex-1">{leg.label}</span>
              {last ? (
                <span className="font-semibold text-primary">
                  arrive {plan.arriveAt}
                </span>
              ) : (
                <span className="text-muted-foreground">{leg.minutes} min</span>
              )}
            </li>
          )
        })}
      </ul>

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
