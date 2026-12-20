import { z } from 'zod'
import { placeResult } from '../../shared/schemas.js'

export { placeSearchRequest } from '../../shared/schemas.js'

/** What POST /api/places/search returns: the places, and who they came from. */
export const placeSearchResponse = z.object({
  places: z.array(placeResult),
  source: z.string(),
})
export type PlaceSearchResponse = z.infer<typeof placeSearchResponse>
