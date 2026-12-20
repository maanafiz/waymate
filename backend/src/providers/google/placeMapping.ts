import { z } from 'zod'
import { distanceM } from '../../core/lib/geo.js'
import type { PlaceResult, PlaceSearchRequest } from '../../shared/schemas.js'

/** The most places we ask Google for and pass on. */
export const MAX_RESULTS = 5

// The only code that knows Text Search's response shape. Fields are optional so one odd place cannot fail the rest.
const googlePlace = z.object({
  id: z.string().optional(),
  displayName: z.object({ text: z.string() }).optional(),
  formattedAddress: z.string().optional(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).optional(),
})
export const googleSearchResponse = z.object({ places: z.array(googlePlace).default([]) })

/** Google's places in Google's order, dropping any without an id, a name or a location. */
export function mapSearchResults(
  raw: z.infer<typeof googleSearchResponse>,
  near?: PlaceSearchRequest['near'],
): PlaceResult[] {
  return raw.places.slice(0, MAX_RESULTS).flatMap((p): PlaceResult[] => {
    if (!p.id || !p.displayName?.text || !p.location) return []
    const point = { lat: p.location.latitude, lng: p.location.longitude }
    return [
      {
        placeId: p.id,
        name: p.displayName.text,
        address: p.formattedAddress ?? '',
        ...point,
        distanceM: near ? Math.round(distanceM(near, point)) : null,
      },
    ]
  })
}
