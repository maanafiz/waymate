// Where place searches look when the person's location is not known: never nowhere, so a search never returns any country.
import type { LatLng } from '../../shared/geo.js'

/** The person's area when their location is not known. */
export interface DefaultArea {
  point: LatLng
  name: string
}

/** St. John's, NL: the same point the map opens on (frontend DEFAULT_CENTER). Override with DEFAULT_AREA="lat,lng". */
export const ST_JOHNS: DefaultArea = { point: { lat: 47.5615, lng: -52.7126 }, name: "St. John's" }

/** The default area for a configured point, or St. John's. */
export const defaultAreaAt = (point?: LatLng): DefaultArea => (point ? { point, name: `the default area (${point.lat}, ${point.lng})` } : ST_JOHNS)
