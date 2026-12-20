import { addressWithin, shortAddress } from "./address"
import type { LatLng } from "./geo"

const WAIT_MS = 10_000
/** How long a trip start waits for its address before using "Current location". */
const START_WAIT_MS = 2_000

let geocoding: Promise<google.maps.GeocodingLibrary> | null = null

/** Waits for the Maps script that <APIProvider> adds, then loads the geocoding library once. */
function loadGeocoding() {
  geocoding ??= new Promise<google.maps.GeocodingLibrary>((resolve, reject) => {
    const started = Date.now()
    const timer = window.setInterval(() => {
      if (typeof google !== "undefined" && google.maps?.importLibrary) {
        window.clearInterval(timer)
        google.maps.importLibrary("geocoding").then((l) => resolve(l as google.maps.GeocodingLibrary), reject)
      } else if (Date.now() - started > WAIT_MS) {
        window.clearInterval(timer)
        reject(new Error("Maps did not load"))
      }
    }, 250)
  }).catch((e) => {
    geocoding = null
    throw e
  })
  return geocoding
}

/** The short street address ("123 Water St") of a position. Throws if Google cannot look it up. */
export async function lookUpAddress(position: LatLng): Promise<string | null> {
  const { Geocoder } = await loadGeocoding()
  const { results } = await new Geocoder().geocode({ location: position })
  return shortAddress(results)
}

/** The address of a position for a trip start: null if it fails or takes too long, never throws. */
export const addressForStart = (position: LatLng) => addressWithin(() => lookUpAddress(position), START_WAIT_MS)
