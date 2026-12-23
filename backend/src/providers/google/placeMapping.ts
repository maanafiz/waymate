import { z } from 'zod'
import { distanceM } from '../../shared/geo.js'
import type { PlaceSearchRequest } from '../../shared/schemas.js'
import type { PlaceCandidate } from '../placeProvider.js'

/** The most places we pass on. */
export const MAX_RESULTS = 5
/** How many we ask Google for, so that dropping transit stops still leaves enough. Still one request. */
export const GOOGLE_PAGE_SIZE = 10

/**
 * Transit stops share names with what is near them ("Avalon Mall" is also a bus stop), so they are left out
 * unless the search asks for one.
 */
const TRANSIT_TYPES = new Set([
  'bus_stop',
  'bus_station',
  'transit_station',
  'transit_depot',
  'train_station',
  'subway_station',
  'light_rail_station',
  'taxi_stand',
  'ferry_terminal',
  'park_and_ride',
])
/**
 * A place that is shut for good is no use as a stop or a destination, so it is dropped. A place that is shut for now
 * (often seasonal, like Cape Spear in winter) is still somewhere to drive to, so it is kept and marked. No status: kept.
 */
const CLOSED_FOR_GOOD = 'CLOSED_PERMANENTLY'
const CLOSED_FOR_NOW = 'CLOSED_TEMPORARILY'

const ASKS_FOR_TRANSIT = /\b(bus|buses|stops?|stations?|terminals?|transit|trains?|ferry|ferries|taxis?|metrobus|subway)\b/i

// The only code that knows Text Search's response shape. Fields are optional so one odd place cannot fail the rest.
const googlePlace = z.object({
  id: z.string().optional(),
  displayName: z.object({ text: z.string() }).optional(),
  formattedAddress: z.string().optional(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).optional(),
  accessibilityOptions: z.object({ wheelchairAccessibleParking: z.boolean().optional() }).optional(),
  primaryType: z.string().optional(),
  businessStatus: z.string().optional(),
})
export const googleSearchResponse = z.object({ places: z.array(googlePlace).default([]) })

/**
 * Google's places in Google's order, at most MAX_RESULTS, dropping any without an id, a name or a location,
 * places closed for good, and transit stops unless `text` asks for transit. Places closed for now are marked.
 */
export function mapSearchResults(
  raw: z.infer<typeof googleSearchResponse>,
  near?: PlaceSearchRequest['near'],
  text = '',
): PlaceCandidate[] {
  const keepTransit = ASKS_FOR_TRANSIT.test(text)
  return raw.places.flatMap((p): PlaceCandidate[] => {
    if (!p.id || !p.displayName?.text || !p.location) return []
    if (!keepTransit && p.primaryType && TRANSIT_TYPES.has(p.primaryType)) return []
    if (p.businessStatus === CLOSED_FOR_GOOD) return []
    const point = { lat: p.location.latitude, lng: p.location.longitude }
    return [
      {
        placeId: p.id,
        name: p.displayName.text,
        address: p.formattedAddress ?? '',
        ...point,
        distanceM: near ? Math.round(distanceM(near, point)) : null,
        wheelchairParking: p.accessibilityOptions?.wheelchairAccessibleParking ?? null,
        type: p.primaryType ?? null,
        ...(p.businessStatus === CLOSED_FOR_NOW && { temporarilyClosed: true }),
      },
    ]
  }).slice(0, MAX_RESULTS)
}
