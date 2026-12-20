import type { TripCardLeg } from "./TripCard"
import type { Trip } from "@/domain/trip"

export const CURRENT_LOCATION = "Current location"

/** "Current location to Avalon Mall": the default title for a trip with no name. */
export function routeTitle(from: string | null, legs: TripCardLeg[]) {
  return `${from ?? CURRENT_LOCATION} to ${legs.at(-1)?.label ?? "…"}`
}

/** The same "from to to" title for a saved trip. */
export const tripTitle = (t: Pick<Trip, "from" | "to">) =>
  `${t.from ?? CURRENT_LOCATION} to ${t.to}`
