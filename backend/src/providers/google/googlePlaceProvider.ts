import { env } from '../../config/env.js'
import { UpstreamError } from '../../errors.js'
import type { PlaceResult, PlaceSearchRequest } from '../../schemas/placeSearch.js'
import type { PlaceProvider } from '../placeProvider.js'
import { PLACES_SERVICE, postJson } from './http.js'
import { googleSearchResponse, mapSearchResults, MAX_RESULTS } from './placeMapping.js'

// Text Search (New): handles both a name ("Avalon Mall") and a category ("cafe"), so nothing classifies the text.
const URL = 'https://places.googleapis.com/v1/places:searchText'
// Only the fields we return: keeps the response small and the request cheaper.
const FIELD_MASK = ['places.id', 'places.displayName', 'places.formattedAddress', 'places.location'].join(',')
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
