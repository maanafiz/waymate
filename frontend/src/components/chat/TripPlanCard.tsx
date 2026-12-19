import { FlagIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { TripPlan } from "./types"

interface TripPlanCardProps {
  plan: TripPlan
  /** Not wired yet: the trip flow is undecided. Buttons render but do nothing. */
  onStartTrip?: (plan: TripPlan) => void
  onChange?: (plan: TripPlan) => void
}

/** Static placeholder route; swap for the real map once feature/map lands. */
function MiniMapPlaceholder() {
  return (
    <svg
      viewBox="0 0 240 100"
      role="img"
      aria-label="Route preview (placeholder)"
      className="h-24 w-full rounded-lg bg-map-cream"
    >
      <ellipse cx="190" cy="78" rx="40" ry="18" fill="var(--map-water)" />
      <path
        d="M0 60 Q80 40 240 50"
        stroke="#e8d9a8"
        strokeWidth="5"
        fill="none"
      />
      <path
        d="M100 6 L100 30 Q100 48 118 58 L130 96"
        stroke="var(--brand-amber)"
        strokeWidth="3.5"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="100" cy="8" r="5" fill="var(--brand-amber)" />
      <circle cx="130" cy="94" r="5" fill="var(--primary)" />
    </svg>
  )
}

export function TripPlanCard({ plan, onStartTrip, onChange }: TripPlanCardProps) {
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

      <div className="mt-2">
        <MiniMapPlaceholder />
      </div>

      <ul className="mt-3 space-y-1.5 text-xs">
        {plan.stops.map((stop, i) => {
          const last = i === plan.stops.length - 1
          return (
            <li key={stop.name} className="flex items-center gap-2">
              <span
                aria-hidden
                className="size-1.5 shrink-0 rounded-full bg-brand-amber"
              />
              <span className="flex-1">{stop.name}</span>
              {last ? (
                <span className="font-semibold text-primary">
                  arrive {plan.arriveAt}
                </span>
              ) : (
                <span className="text-muted-foreground">
                  {stop.minutes} min
                </span>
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
        <Button
          variant="outline"
          className="h-9 rounded-xl px-4"
          onClick={() => onChange?.(plan)}
        >
          Change
        </Button>
      </div>
    </div>
  )
}
