import type { PlaceValue } from "@/components/trip/add/PlaceInput"
import { guessDestination } from "@/lib/destination-guess"
import type { ChatFailure } from "./use-chat"

/**
 * What goes in the Add Trip form's To field after a failed turn: the place Mate
 * had already routed to, as chosen, or else typed text the person picks from.
 */
export function fallbackDestination({ message, destination }: ChatFailure): PlaceValue {
  if (!destination) return { text: guessDestination(message) }
  const { placeId, name, address, lat, lng } = destination
  return { text: [name, address].filter(Boolean).join(", "), placeId, point: { label: name, lat, lng } }
}
