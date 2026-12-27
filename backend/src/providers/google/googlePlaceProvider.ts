import codec from '@googlemaps/polyline-codec'
import { UpstreamError } from '../../core/errors.js'
import type { LatLng } from '../../shared/geo.js'
import type { PlaceSearchRequest } from '../../shared/schemas.js'
import type { PlaceCandidate, PlaceProvider } from '../placeProvider.js'
import type { Logger } from '../../core/logger.js'
import { PLACES_SERVICE, postJson } from './http.js'
import { GOOGLE_PAGE_SIZE, googleSearchResponse, mapSearchResults } from './placeMapping.js'

// Text Search (New): handles both a name ("Avalon Mall") and a category ("cafe"), so nothing classifies the text.
const URL = 'https://places.googleapis.com/v1/places:searchText'
// Only the fields we return: keeps the response small and the request cheaper.
// accessibilityOptions and primaryType are billed at the same tier as displayName (Text Search Pro).
const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.accessibilityOptions',
  'places.primaryType',
  // Text Search Pro, like the fields above: dropping closed places costs nothing extra.
  'places.businessStatus',
].join(',')
/** Places near the centre are favoured, not sorted first: a soft bias, so places further away still appear. 50 km is Google's maximum. */
const BIAS_RADIUS_M = 50_000

/** The request body for Google. No `near` means no bias, and nothing to be nearest to. */
export function searchBody({ text, near, nearest }: PlaceSearchRequest & { nearest?: boolean }) {
  return {
    textQuery: text,
    pageSize: GOOGLE_PAGE_SIZE,
    languageCode: 'en-CA',
    ...(near && {
      locationBias: {
        circle: { center: { latitude: near.lat, longitude: near.lng }, radius: BIAS_RADIUS_M },
      },
      // Google's own order is by relevance, so the closest place may not even be among its first ones.
      ...(nearest && { rankPreference: 'DISTANCE' }),
    }),
  }
}

/** The request body for places on the way along a route. The route takes the place of the location bias. */
export function alongRouteBody({ text, path }: { text: string; path: LatLng[] }) {
  return {
    ...searchBody({ text }),
    // Google takes an encoded polyline at precision 5.
    searchAlongRouteParameters: { polyline: { encodedPolyline: codec.encode(path.map((p) => [p.lat, p.lng]), 5) } },
  }
}

/**
 * Google Text Search (New) behind the PlaceProvider adapter. Shared by the Add Trip form
 * (through POST /api/places/search) and, later, the chatbot.
 */
export const createGooglePlaceProvider = ({ apiKey, log }: { apiKey: string; log: Logger }): PlaceProvider => {
  async function search(body: unknown, text: string, near: LatLng | undefined, signal?: AbortSignal): Promise<PlaceCandidate[]> {
    const raw = await postJson({
      url: URL,
      apiKey,
      headers: { 'X-Goog-FieldMask': FIELD_MASK },
      body,
      service: PLACES_SERVICE,
      log,
      signal,
    })
    const parsed = googleSearchResponse.safeParse(raw)
    if (!parsed.success) {
      log.warn({ upstream: PLACES_SERVICE.log }, 'Unexpected response shape')
      throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, 'The place search gave an unexpected answer')
    }
    return mapSearchResults(parsed.data, near, text)
  }

  return {
    source: 'google',
    searchPlaces: (query, signal) => search(searchBody(query), query.text, query.near, signal),
    searchAlongRoute: (req, signal) => search(alongRouteBody(req), req.text, req.near, signal),
  }
}
