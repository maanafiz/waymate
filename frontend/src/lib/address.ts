import { distanceM, type LatLng } from "./geo"

/** The position must move this far before the address is looked up again. */
export const MOVE_THRESHOLD_M = 100

/** True when there is no earlier lookup, or the device has moved far enough since it. */
export const needsLookup = (last: LatLng | null, next: LatLng) => !last || distanceM(last, next) > MOVE_THRESHOLD_M

/** The part of a Google geocoder result used here. */
export interface GeocodeResult {
  formatted_address: string
  address_components: { short_name: string; types: string[] }[]
}

/**
 * "123 Water St" from the first result that has a street, or the first result's
 * full address when none does. null when there are no results.
 */
export function shortAddress(results: GeocodeResult[]): string | null {
  for (const r of results) {
    const part = (type: string) => r.address_components.find((c) => c.types.includes(type))?.short_name
    const route = part("route")
    if (route) return [part("street_number"), route].filter(Boolean).join(" ")
  }
  return results[0]?.formatted_address || null
}

/** The result of `lookup`, or null if it fails or takes longer than `ms`. Never throws. */
export function addressWithin(lookup: () => Promise<string | null>, ms: number): Promise<string | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms)
    lookup().then(
      (a) => {
        clearTimeout(timer)
        resolve(a)
      },
      () => {
        clearTimeout(timer)
        resolve(null)
      },
    )
  })
}
