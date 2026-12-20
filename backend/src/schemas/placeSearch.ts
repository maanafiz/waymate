import { z } from 'zod'

/** What the form and the chatbot send: the typed text, and where the user is (optional). */
export const placeSearchRequest = z.object({
  text: z.string().trim().min(2).max(200),
  near: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
})
export type PlaceSearchRequest = z.infer<typeof placeSearchRequest>

/** One real Google place. distanceM is straight-line from `near`, or null without it. */
export const placeResult = z.object({
  placeId: z.string(),
  name: z.string(),
  address: z.string(),
  lat: z.number(),
  lng: z.number(),
  distanceM: z.number().nullable(),
})
export type PlaceResult = z.infer<typeof placeResult>

/** What POST /api/places/search returns: the places, and who they came from. */
export const placeSearchResponse = z.object({
  places: z.array(placeResult),
  source: z.string(),
})
export type PlaceSearchResponse = z.infer<typeof placeSearchResponse>
