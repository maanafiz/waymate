import type { LatLng } from '../shared/geo.js'
import type { PlaceResult, PlaceSearchRequest } from '../shared/schemas.js'

/** A found place with what else the provider knows. The places API sends only the PlaceResult fields. */
export type PlaceCandidate = PlaceResult & {
  /** Wheelchair-accessible parking. Null when the provider does not say. */
  wheelchairParking: boolean | null
  /** The provider's main type for the place, such as "gas_station". Null when it does not say. */
  type: string | null
  /** Set when the provider says the place is closed for now (often seasonal). Left out otherwise. */
  temporarilyClosed?: true
}

/** A search for places. `unbiased` looks everywhere: `near` then only measures `distanceM`. */
export type PlaceQuery = PlaceSearchRequest & { unbiased?: true }

/** Turns typed text into real places with coordinates. Every provider adapter returns this shape. */
export interface PlaceProvider {
  /** Who the places come from, e.g. "google". Sent to the client so real and simulated data stay distinct. */
  source: string
  /** Up to 5 real places in the provider's order. Empty when nothing matches. Throws UpstreamError if the provider fails. */
  searchPlaces(req: PlaceQuery, signal?: AbortSignal): Promise<PlaceCandidate[]>
  /** Like searchPlaces, but for places on the way along `path`. `near` only fills in `distanceM`. */
  searchAlongRoute(req: { text: string; path: LatLng[]; near?: LatLng }, signal?: AbortSignal): Promise<PlaceCandidate[]>
  /** The short street address at a position, such as "48 Kenmount Rd". Null when it cannot be found; never throws. */
  addressAt(position: LatLng, signal?: AbortSignal): Promise<string | null>
}
