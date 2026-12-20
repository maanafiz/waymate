import type { PlaceValue } from "./PlaceInput"

/**
 * A place counts as filled in only when it was picked from the suggestions and
 * its coordinates have loaded. Typed text is never accepted: the app cannot
 * guess where an address is, and the server does not look names up.
 */
export function isPlaceChosen(place: PlaceValue) {
  return !!place.point
}
