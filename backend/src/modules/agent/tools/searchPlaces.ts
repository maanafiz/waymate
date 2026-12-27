// Finds real places. The AI says what and for which part of the trip; code decides where to look and how clear the answer is.
import { z } from 'zod'
import type { PlaceCandidate } from '../../../providers/placeProvider.js'
import { distanceM } from '../../../shared/geo.js'
import { placeSlot, type PlaceSlot } from '../agent.schemas.js'
import { Refused } from '../refused.js'
import { CANNOT, routeRequest } from '../trip.js'
import type { Match, Turn } from '../turn.js'
import { defineTool } from './defineTool.js'

const NEAR_M = 50_000
/** Where a start is searched when their location is off. With no point, Google searches around our server. */
const ST_JOHNS = { lat: 47.5615, lng: -52.7126 }
const HERE = /^(here|(my )?(current )?location)$/i
/** Only the person knows where these are: the map service would find some shop. Once the app can save places, look them up here. */
const PERSONAL = /^(my |.+['’]s )?(home|house|place|work|office)$/i

/** What the AI reads with the places: what to do next. */
const NEXT: Record<Match, string> = {
  one: 'Save it with update_trip.',
  several: 'The app shows these to the person. Ask which one, and do not list them.',
  far: 'Nothing is within 50 km. The app shows these. Say how far, and ask if they want it.',
  none: 'Nothing was found. Say so, and ask for another name or an address.',
  personal: 'They named a place only they know, like home. Ask for that address only: the other places can wait.',
}

export const searchPlaces = defineTool({
  name: 'search_places',
  description: 'Find real places for one part of the trip. Stops are found along the route.',
  args: z.strictObject({
    query: z.string().trim().min(2).max(200).describe('Only the name or kind of place, like "Signal Hill", "bakery" or "home"'),
    slot: placeSlot.describe('Start is where the trip begins. The destination is where it ends, the last place they go. A stop is any place in between'),
    wheelchairParking: z.boolean().optional().describe('Only if they ask for accessible parking'),
    nearest: z.boolean().optional().describe('Only if they ask for the nearest or closest one'),
    otherWishes: z.string().trim().min(1).max(100).optional().describe('What else they want from the place that no other field covers, like "quiet" or "cheap"'),
  }),
  async run({ query, slot, wheelchairParking, nearest, otherWishes }, turn) {
    if (otherWishes) turn.otherWishes = true
    if (slot === 'start' && turn.location && HERE.test(query)) return { next: 'The app knows where they are. Send startId as null.', places: [] }
    turn.status('Searching for places…')
    // The AI sometimes asks for the nearest on its own, so it only counts when the person said it.
    // Once they named home as the destination, no other place can become it in this message.
    const personal = HERE.test(query) || PERSONAL.test(query) || turn.searches.get(slot)?.match === 'personal'
    const { found, far } = personal ? { found: [], far: false } : await look(query, slot, turn, nearest && turn.wantsNearest)
    const fit = wheelchairParking ? found.filter((p) => p.wheelchairParking) : found
    const match = personal ? 'personal' : matchOf(query, fit, far)
    const places = match === 'one' ? fit.slice(0, 1) : fit
    turn.searches.set(slot === 'stop' ? `stop: ${query}` : slot, { slot, query, match, places })
    return { next: otherWishes ? `${NEXT[match]} ${CANNOT}` : NEXT[match], places: places.map((p) => describe(p, turn)) }
  },
})

async function look(query: string, slot: PlaceSlot, turn: Turn, nearest?: boolean): Promise<{ found: PlaceCandidate[]; far: boolean }> {
  // The trip with what this message has just found, even before it is saved.
  const trip = { ...turn.trip }
  for (const part of ['start', 'destination'] as const) {
    const search = turn.searches.get(part)
    if (search?.match === 'one') trip[part] = search.places[0]
    else if (slot === 'stop' && (search || (part === 'destination' && !trip.destination))) {
      throw new Refused(`Stops are found along the route, and the ${part} is not clear yet. Ask about the ${part} first.`)
    }
  }
  const request = routeRequest(trip, turn.location)
  if (slot === 'stop' && request) {
    const { path } = await turn.maps.route(request)
    const onTheWay = await turn.maps.searchAlong(query, path, request.from)
    // Still on their way, but the closest to the start of the drive comes first.
    if (nearest) onTheWay.sort((a, b) => distanceM(request.from, a) - distanceM(request.from, b))
    if (onTheWay.length) return { found: onTheWay, far: false }
  }

  const centre = slot === 'start' ? (turn.location ?? ST_JOHNS) : (trip.start ?? turn.location)
  if (!centre) throw new Refused('Nowhere to search around: their location is off and there is no start. Ask where they start.')
  const found = await turn.maps.search(query, centre, nearest)
  const near = found.filter((p) => distanceM(centre, p) <= NEAR_M)
  return near.length ? { found: near, far: false } : { found, far: true }
}

const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** "one" when there is one place, or when only the first has exactly the name they said. */
function matchOf(query: string, places: PlaceCandidate[], far: boolean): Match {
  if (!places.length) return 'none'
  if (far) return 'far'
  const [first, ...others] = places.map((p) => words(p.name) === words(query))
  return places.length === 1 || (first && !others.includes(true)) ? 'one' : 'several'
}

/** No coordinates: the AI works with ids. */
const describe = (place: PlaceCandidate, turn: Turn) => ({
  id: turn.places.add(place),
  name: place.name,
  address: place.address,
  ...(place.distanceM !== null && { straightLineKm: Math.round(place.distanceM / 100) / 10 }),
  ...(place.wheelchairParking && { wheelchairParking: true }),
  ...(place.temporarilyClosed && { temporarilyClosed: true }),
})
