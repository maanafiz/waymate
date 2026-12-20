import { z } from 'zod'
import { env } from '../../config/env.js'
import { UpstreamError } from '../../errors.js'
import { distanceM } from '../../lib/geo.js'
import type { PlaceResult, PlaceSearchRequest } from '../../schemas/placeSearch.js'
import type { PlaceProvider } from '../placeProvider.js'
import { PLACES_SERVICE, postJson } from './http.js'

// Text Search (New): handles both a name ("Avalon Mall") and a category ("cafe"), so nothing classifies the text.
const URL = 'https://places.googleapis.com/v1/places:searchText'
// Only the fields we return: keeps the response small and the request cheaper.
const FIELD_MASK = ['places.id', 'places.displayName', 'places.formattedAddress', 'places.location'].join(',')
const MAX_RESULTS = 5
/** Places near the user rank first. Soft: places further away still appear. 50 km is Google's maximum. */
const BIAS_RADIUS_M = 50_000

/** The request body for Google. No `near` means no bias. */
export function searchBody({ text, near }: PlaceSearchRequest) {
  return {
    textQuery: text,
    pageSize: MAX_RESULTS,
    languageCode: 'en-CA',
    ...(near && {
      locationBias: {
        circle: { center: { latitude: near.lat, longitude: near.lng }, radius: BIAS_RADIUS_M },
      },
    }),
  }
}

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

/**
 * Google Text Search (New) behind the PlaceProvider adapter. Shared by the Add Trip form
 * (through POST /api/places/search) and, later, the chatbot.
 */
export const googlePlaceProvider: PlaceProvider = {
  source: 'google',
  async searchPlaces(query: PlaceSearchRequest, signal?: AbortSignal): Promise<PlaceResult[]> {
    const raw = await postJson(
      URL,
      env.GOOGLE_MAPS_API_KEY,
      { 'X-Goog-FieldMask': FIELD_MASK },
      searchBody(query),
      signal,
      PLACES_SERVICE,
    )
    const parsed = googleSearchResponse.safeParse(raw)
    if (!parsed.success) {
      console.error(JSON.stringify({ upstream: PLACES_SERVICE.log, problem: 'unexpected response shape' }))
      throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, 'The place search gave an unexpected answer')
    }
    return mapSearchResults(parsed.data, query.near)
  },
}
