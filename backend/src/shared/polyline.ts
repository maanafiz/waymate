import codec from '@googlemaps/polyline-codec'
import type { LatLng } from './geo.js'

/**
 * How we store route paths (trips.path_encoded): the encoded polyline format at precision 5.
 * This is our storage format, not a provider's: adapters decode their own responses and hand over plain points.
 */
const STORAGE_PRECISION = 5

export const encodePath = (points: LatLng[]): string => codec.encode(points, STORAGE_PRECISION)

export const decodePath = (encoded: string): LatLng[] =>
  codec.decode(encoded, STORAGE_PRECISION).map(([lat, lng]) => ({ lat, lng }))
