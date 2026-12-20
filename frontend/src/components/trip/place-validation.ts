import type { PlaceValue } from "./PlaceInput"

/**
 * A place counts as filled in when it has text and, when suggestions are live,
 * was picked from the list. The app never guesses an address. If suggestions
 * are unavailable, typed text is accepted so the app stays usable.
 */
export function isPlaceChosen(place: PlaceValue, requirePick: boolean) {
  return place.text.trim().length > 0 && (!requirePick || !!place.placeId)
}
