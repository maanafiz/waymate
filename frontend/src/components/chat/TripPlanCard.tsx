import { RouteIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { StepTimeline } from "@/components/nav/StepTimeline"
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
          <RouteIcon className="size-3" />
          {plan.route.totalKm} km
        </span>
      </div>

      <StepTimeline
        className="mt-3 text-xs"
        currentIndex={-1}
        items={[
          { title: plan.route.origin.label },
          ...plan.route.legs.map((leg, i) => {
            const last = i === plan.route.legs.length - 1
            return {
              title: leg.label,
              sub: `${leg.distanceKm} km · ${leg.minutes} min`,
              trailing: last ? (
                <b className="text-primary">arrive {plan.arriveAt}</b>
              ) : undefined,
            }
          }),
        ]}
      />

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
