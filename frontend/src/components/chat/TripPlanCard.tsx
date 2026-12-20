import { TripCard } from "@/components/trip/TripCard"
import type { TripPlan } from "./types"

interface TripPlanCardProps {
  plan: TripPlan
  /** Opens the driving screen (wired in App). */
  onStartTrip?: (plan: TripPlan) => void
}

export function TripPlanCard({ plan, onStartTrip }: TripPlanCardProps) {
  const legs = plan.route.legs
  return (
    <TripCard
      title={`${plan.route.origin.label} to ${plan.destination}`}
      distanceKm={plan.route.totalKm}
      currentIndex={-1}
      items={[
        {
          title: plan.route.origin.label,
          trailing: <b className="text-primary">leave {plan.departAt}</b>,
        },
        ...legs.map((leg, i) => ({
          title: leg.label,
          sub: `${leg.distanceKm} km · ${leg.minutes} min`,
          trailing:
            i === legs.length - 1 ? (
              <b className="text-primary">arrive {plan.arriveAt}</b>
            ) : undefined,
        })),
      ]}
      actionLabel="Start trip"
      onAction={() => onStartTrip?.(plan)}
    />
  )
}
