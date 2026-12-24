// Finds real places. The AI says what and for which part of the trip; code decides where to look and how clear the answer is.
import { z } from 'zod'
import type { PlaceCandidate } from '../../../providers/placeProvider.js'
import { distanceM } from '../../../shared/geo.js'
import { placeSlot, type PlaceSlot } from '../agent.schemas.js'
import { Refused } from '../refused.js'
import { routeRequest } from '../trip.js'
import type { Match, Turn } from '../turn.js'
import { defineTool } from './defineTool.js'

const NEAR_M = 50_000
/** A big mall is about this wide. */
const INSIDE_M = 500
/** The map service would find some shop with that name. */
const NOT_A_PLACE_NAME = /^(my )?(home|house|work|office|here|current location)$/i

export const searchPlaces = defineTool({
  name: 'search_places',
  description: `Find real places for one part of the trip. The app decides where to look: stops are found along the route.
match says what to do next:
- "one": save it
- "several": ask which one
- "far": nothing is within 50 km. Say how far it is and ask if they want it
- "none": say so and ask for another name or an address`,
  args: z.strictObject({
    query: z.string().trim().min(2).max(200).describe('What they called it, like "Signal Hill" or "bakery"'),
    slot: placeSlot.describe('The part of the trip it is for'),
    wheelchairParking: z.boolean().optional().describe('Only if they ask for accessible parking'),
  }),
  async run({ query, slot, wheelchairParking }, turn) {
    turn.status('Searching for places…')
    const { found, far } = NOT_A_PLACE_NAME.test(query) ? { found: [], far: false } : await look(query, slot, turn)
    const suitable = wheelchairParking ? found.filter((p) => p.wheelchairParking) : found
    const fit = suitable.filter((p, i) => !suitable.slice(0, i).some((whole) => isInside(p, whole, query)))
    const match = matchOf(query, fit, far)
    const places = match === 'one' ? fit.slice(0, 1) : fit
    turn.searches.set(slot === 'stop' ? `stop: ${query}` : slot, { slot, query, match, places })
    return { match, places: places.map((p) => describe(p, turn)) }
  },
})

async function look(query: string, slot: PlaceSlot, turn: Turn): Promise<{ found: PlaceCandidate[]; far: boolean }> {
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
    if (onTheWay.length) return { found: onTheWay, far: false }
  }

  const centre = slot === 'start' ? turn.location : (trip.start ?? turn.location)
  if (!centre && slot !== 'start') throw new Refused('Nowhere to search around: their location is off and there is no start. Ask where they start.')
  const found = await turn.maps.search(query, centre)
  const near = centre ? found.filter((p) => distanceM(centre, p) <= NEAR_M) : found
  return near.length ? { found: near, far: false } : { found, far: true }
}

const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Part of the place they named, like the food court of the mall they asked for: not another choice. */
function isInside(place: PlaceCandidate, whole: PlaceCandidate, query: string): boolean {
  const [part, name] = [words(place.name), words(whole.name)]
  return name.includes(words(query)) && part !== name && ` ${part} `.includes(` ${name} `) && distanceM(place, whole) <= INSIDE_M
}

/** "one" when there is one place, or when only the first one's name holds what they asked for. */
function matchOf(query: string, places: PlaceCandidate[], far: boolean): Match {
  if (!places.length) return 'none'
  if (far) return 'far'
  const [first, ...others] = places.map((p) => words(p.name).includes(words(query)))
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
