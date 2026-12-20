import { TripCard } from "@/components/trip/TripCard"
import type { TripPlan } from "./types"

interface TripPlanCardProps {
  plan: TripPlan
  /** Opens the driving screen (wired in App). */
  onStartTrip?: (plan: TripPlan) => void
}

export function TripPlanCard({ plan, onStartTrip }: TripPlanCardProps) {
  return (
    <TripCard
      from={plan.route.origin.label}
      legs={plan.route.legs}
      totalKm={plan.route.totalKm}
      departAt={plan.departAt}
      status="planned"
      actionLabel="Start trip"
      onAction={() => onStartTrip?.(plan)}
    />
  )
}
