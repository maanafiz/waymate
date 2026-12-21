/** A point on the map, in degrees. Shared by the map and the location features. */
export type LatLng = {
  lat: number
  lng: number
}

/** Where the map opens before we know the user's location: downtown St. John's, NL. */
export const DEFAULT_CENTER: LatLng = { lat: 47.5615, lng: -52.7126 }

export const DEFAULT_ZOOM = 13

/** Straight-line distance between two points, in metres (haversine). */
export function distanceM(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h))
}
