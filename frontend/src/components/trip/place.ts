import type { TripCardLeg } from "./TripCard"

export const CURRENT_LOCATION = "Current location"

/** "Current location to Avalon Mall": the default title for a trip with no name. */
export function routeTitle(from: string | null, legs: TripCardLeg[]) {
  return `${from ?? CURRENT_LOCATION} to ${legs.at(-1)?.label ?? "…"}`
}
