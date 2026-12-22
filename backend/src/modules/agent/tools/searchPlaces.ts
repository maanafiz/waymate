// search_places: real places for the trip. The model says what it looks for and which part of the trip it is for;
// the code decides where to look, so the model never chooses a search area. The trip's start and destination
// come from the conversation's trip.
import { z } from 'zod'
import type { PlaceCandidate, PlaceProvider } from '../../../providers/placeProvider.js'
import type { RouteProvider } from '../../../providers/routeProvider.js'
import { distanceM, type LatLng } from '../../../shared/geo.js'
import { placeSlot } from '../agent.schemas.js'
import { HERE, type PlaceRegistry } from '../placeRegistry.js'
import { ST_JOHNS, type DefaultArea } from '../searchArea.js'
import { purposeOf } from '../stopEstimates.js'
import { findRoute, resolveDraft } from '../tripPlanning.js'
import { defineTool, type RunContext } from './registry.js'

/** Further than this from where an area search looked, a place is in another area. */
export const OUTSIDE_AREA_KM = 50
/** The note when every match was in another area. */
export const FAR_ONLY = `Only far matches, more than ${OUTSIDE_AREA_KM} km away, so they are left out: ask which area.`

/** Registers found places and describes them to the model. No coordinates: the model works with ids. */
export function describePlaces(found: PlaceCandidate[], places: PlaceRegistry) {
  return found.map((p) => ({
    id: places.add(p),
    name: p.name,
    address: p.address,
    ...(p.distanceM === null ? {} : { straightLineKm: Math.round(p.distanceM / 100) / 10 }),
    purpose: purposeOf(p.type),
    ...(p.wheelchairParking === null ? {} : { wheelchairParking: p.wheelchairParking }),
  }))
}

const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** "one" when there is one place, or only the first one's name holds the query; "several" or "none" otherwise. */
export function matchOf(query: string, names: string[]): 'one' | 'several' | 'none' {
  if (names.length <= 1) return names.length ? 'one' : 'none'
  const q = words(query)
  const holds = names.map((n) => words(n).includes(q))
  return holds[0] && !holds.slice(1).some(Boolean) ? 'one' : 'several'
}

const args = z.object({
  query: z.string().trim().min(2).max(200).describe('As the person said it, e.g. "Avalon Mall", "gas station"'),
  placeIs: z
    .enum(['name', 'type'])
    .describe(
      '"name" for one specific place or address (e.g. "Avalon Mall", "25 Wadland Crescent"); "type" for a kind of place, or a chain or brand with many branches (e.g. "gas station", "salon", "Tim Hortons", "Irving")',
    ),
  slot: placeSlot.describe('The part of the trip it is for: "start", "destination" or "stop"'),
  wheelchairParking: z.boolean().default(false).describe('Only places confirmed to have wheelchair-accessible parking'),
})

type Centre = { point: LatLng; label: string }

/** The person's area: their location, or the default area when it is not known. */
const personArea = (ctx: RunContext, fallback: DefaultArea): Centre =>
  ctx.places.location
    ? { point: ctx.places.location, label: 'the person' }
    : { point: fallback.point, label: `${fallback.name} (default area: the person's location is not available)` }

/** The trip's start, when it is set and can be placed. */
function tripStart(ctx: RunContext): Centre | undefined {
  const { start } = ctx.trip
  if (start === HERE) return ctx.places.location && { point: ctx.places.location, label: 'the person' }
  return start && { point: { lat: start.lat, lng: start.lng }, label: start.name }
}

export const searchPlaces = (places: PlaceProvider, routes: RouteProvider, defaultArea: DefaultArea = ST_JOHNS) =>
  defineTool({
    name: 'search_places',
    description:
      'Find real places for the trip. Use it for every place that has no id yet. ' +
      'Pass the query as the person said it, whether it is a name or a type of place, and the slot it is for. A type of stop is searched along the route between the start and destination set with update_trip, and a type of destination around the start. ' +
      'Returns match, and up to 5 places, each with an id you can use from your next step, a name, an address, straightLineKm and a suggested purpose; note says when the search could not look where it should, or found only places far away. ' +
      'Then: match one, use it; several, ask_user; none, tell them or try one clearer query, or ask which area when note says the matches were far away. ' +
      'Do not assume: results are not sorted by distance; straightLineKm is a straight line, not by road; wheelchair parking only where wheelchairParking is true; there is nothing on opening hours or how busy a place is.',
    status: 'Searching for places…',
    args,
    async run({ query, placeIs, slot, wheelchairParking }, ctx) {
      let found: PlaceCandidate[]
      let searchedNear: string
      let area: LatLng | undefined
      let note: string | undefined
      const trip = resolveDraft(ctx.trip, ctx)

      if (placeIs === 'type' && slot === 'stop' && !('missing' in trip)) {
        // A kind of stop: along the drive, so it is on the way.
        const route = await findRoute(routes, trip.request, trip.destination, ctx)
        ctx.spend()
        found = await places.searchAlongRoute({ text: query, path: route.path, near: trip.request.from }, ctx.signal)
        searchedNear = `along the route from ${trip.request.from.label} to ${trip.destination.name}`
      } else {
        let at = personArea(ctx, defaultArea)
        if (placeIs === 'type' && slot === 'stop') {
          note = 'Not along a route: the start and destination are not both set. Set them with update_trip, then search again for stops on the way.'
        } else if (placeIs === 'type' && slot === 'destination') {
          // A kind of destination: around where the trip starts.
          const start = tripStart(ctx)
          if (start) at = start
          else note = "Not around the start: it is not set, so this searched the person's area."
        }
        // Otherwise a name in any slot, or a kind of start: the person's area. A named place is a fixed place.
        ctx.spend()
        found = await places.searchPlaces({ text: query, near: at.point }, ctx.signal)
        searchedNear = at.label
        area = at.point
      }

      const shown = wheelchairParking ? found.filter((p) => p.wheelchairParking) : found
      // A place far from where an area search looked is in another area: left out, so the model never offers it.
      const near = area ? shown.filter((p) => distanceM(area, p) <= OUTSIDE_AREA_KM * 1000) : shown
      if (shown.length && !near.length) note = `${FAR_ONLY} ${note ?? ''}`.trim()
      const described = describePlaces(near, ctx.places)
      return {
        output: {
          // straightLineKm is measured from here: the start of the route for an along-the-route search.
          searchedNear,
          ...(note && { note }),
          match: matchOf(query, described.map((p) => p.name)),
          places: described,
          ...(wheelchairParking && { leftOutWithoutConfirmedWheelchairParking: found.length - shown.length }),
        },
      }
    },
  })
