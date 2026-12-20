import type { TripCardLeg } from "./TripCard"
import { CURRENT_LOCATION, type Trip } from "@/domain/trip"

/** "123 Water St to Avalon Mall": the default title for a trip with no name ("Current location to …" if the start's address is unknown). */
export function routeTitle(from: string | null, legs: TripCardLeg[]) {
  return `${from ?? CURRENT_LOCATION} to ${legs.at(-1)?.label ?? "…"}`
}

/** The same "from to to" title for a saved trip. */
export const tripTitle = (t: Pick<Trip, "from" | "to">) =>
  `${t.from?.label ?? CURRENT_LOCATION} to ${t.to}`
