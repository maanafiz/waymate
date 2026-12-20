import type { PlaceResult, PlaceSearchRequest } from '../schemas/placeSearch.js'

/** Turns typed text into real places with coordinates. Every provider adapter returns this shape. */
export interface PlaceProvider {
  /** Who the places come from, e.g. "google". Sent to the client so real and simulated data stay distinct. */
  source: string
  /** Up to 5 real places in the provider's order. Empty when nothing matches. Throws UpstreamError if the provider fails. */
  searchPlaces(req: PlaceSearchRequest, signal?: AbortSignal): Promise<PlaceResult[]>
}
