import type { LatLng } from '../shared/geo.js'
import type { PlaceResult, PlaceSearchRequest } from '../shared/schemas.js'

/** A found place with what else the provider knows. The places API sends only the PlaceResult fields. */
export type PlaceCandidate = PlaceResult & {
  /** Wheelchair-accessible parking. Null when the provider does not say. */
  wheelchairParking: boolean | null
  /** Set when the provider says the place is closed for now (often seasonal). Left out otherwise. */
  temporarilyClosed?: true
}

/** Turns typed text into real places with coordinates. Every provider adapter returns this shape. */
export interface PlaceProvider {
  /** Who the places come from, e.g. "google". Sent to the client so real and simulated data stay distinct. */
  source: string
  /** Up to 5 real places in the provider's order, or closest first with `nearest`. Empty when nothing matches. Throws UpstreamError if the provider fails. */
  searchPlaces(req: PlaceSearchRequest & { nearest?: boolean }, signal?: AbortSignal): Promise<PlaceCandidate[]>
  /** Like searchPlaces, but for places on the way along `path`. `near` only fills in `distanceM`. */
  searchAlongRoute(req: { text: string; path: LatLng[]; near?: LatLng }, signal?: AbortSignal): Promise<PlaceCandidate[]>
}
