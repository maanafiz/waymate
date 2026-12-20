import codec from '@googlemaps/polyline-codec'
import type { LatLng } from './geo.js'

/** Google's polyline format at precision 5, the precision every provider and our database use. */
const PRECISION = 5

export const encodePath = (points: LatLng[]): string => codec.encode(points, PRECISION)

export const decodePath = (encoded: string): LatLng[] =>
  codec.decode(encoded, PRECISION).map(([lat, lng]) => ({ lat, lng }))
