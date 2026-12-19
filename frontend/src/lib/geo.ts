/** A point on the map, in degrees. Shared by the map and the location features. */
export type LatLng = {
  lat: number
  lng: number
}

/** Where the map opens before we know the user's location: downtown St. John's, NL. */
export const DEFAULT_CENTER: LatLng = { lat: 47.5615, lng: -52.7126 }

export const DEFAULT_ZOOM = 13
