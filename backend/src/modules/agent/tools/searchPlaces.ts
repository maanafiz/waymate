// search_places: real places for the trip. The model says what it looks for and which part of the trip it is for;
// the code decides where to look, so the model never chooses a search area.
import { z } from 'zod'
import type { PlaceCandidate, PlaceProvider } from '../../../providers/placeProvider.js'
import type { RouteProvider } from '../../../providers/routeProvider.js'
import type { LatLng } from '../../../shared/geo.js'
import { placeSlot } from '../agent.schemas.js'
import { HERE, type PlaceRegistry } from '../placeRegistry.js'
import { ST_JOHNS, type DefaultArea } from '../searchArea.js'
import { findRoute, NO_HERE, resolveTrip } from '../tripPlanning.js'
import { defineTool, type RunContext, type ToolOutcome } from './registry.js'

const TRIP_ID = 'a place id, or "here" only when startLocation is available'

/** Registers found places and describes them to the model. No coordinates: the model works with ids. */
export function describePlaces(found: PlaceCandidate[], places: PlaceRegistry) {
  return found.map((p) => ({
    id: places.add(p),
    name: p.name,
    address: p.address,
    ...(p.distanceM === null ? {} : { straightLineKm: Math.round(p.distanceM / 100) / 10 }),
    ...(p.wheelchairParking === null ? {} : { wheelchairParking: p.wheelchairParking }),
  }))
}

const args = z.object({
  query: z.string().trim().min(2).max(200).describe('As the person said it, e.g. "Avalon Mall", "gas station"'),
  placeIs: z
    .enum(['name', 'type'])
    .describe(
      '"name" for one specific place or address (e.g. "Avalon Mall", "25 Wadland Crescent"); "type" for a kind of place, or a chain or brand with many branches (e.g. "gas station", "salon", "Tim Hortons", "Irving")',
    ),
  slot: placeSlot.describe('The part of the trip it is for: "start", "destination" or "stop"'),
  start: z.string().optional().describe(`The id you already have for the trip's start (${TRIP_ID})`),
  destination: z.string().optional().describe(`The id you already have for the trip's destination (${TRIP_ID})`),
  wheelchairParking: z.boolean().default(false).describe('Only places confirmed to have wheelchair-accessible parking'),
})

type Centre = { point: LatLng; label: string }

/** The person's area: their location, or the default area when it is not known. */
const personArea = (ctx: RunContext, fallback: DefaultArea): Centre =>
  ctx.places.location
    ? { point: ctx.places.location, label: 'the person' }
    : { point: fallback.point, label: `${fallback.name} (default area: the person's location is not available)` }

/** A trip place given by id: "here" or a place the model has seen. */
function tripPoint(id: string, ctx: RunContext): Centre | Extract<ToolOutcome, { invalid: string }> {
  if (id === HERE) {
    const here = ctx.places.location
    return here ? { point: here, label: 'the person' } : { invalid: NO_HERE }
  }
  const place = ctx.places.get(id)
  return place ? { point: { lat: place.lat, lng: place.lng }, label: place.name } : ctx.places.refuse(id)
}

export const searchPlaces = (places: PlaceProvider, routes: RouteProvider, defaultArea: DefaultArea = ST_JOHNS) =>
  defineTool({
    name: 'search_places',
    description:
      'Find real places for the trip. Use it for every place that has no id yet. ' +
      'Pass the query as the person said it, whether it is a name or a type of place, the slot it is for, and the ids of the trip\'s start and destination if you have them. ' +
      'Returns up to 5 places, each with an id you can use from your next step, a name, an address and straightLineKm. ' +
      'Then: none, tell them or try one clearer query; one clear match, use it; several, ask_user; one clearly in another city or country, leave it out, and ask which area if none is left. ' +
      'Do not assume: results are not sorted by distance; straightLineKm is a straight line, not by road; wheelchair parking only where wheelchairParking is true; there is nothing on opening hours or how busy a place is.',
    status: 'Searching for places…',
    args,
    async run({ query, placeIs, slot, start, destination, wheelchairParking }, ctx) {
      let found: PlaceCandidate[]
      let searchedNear: string

      if (placeIs === 'type' && slot === 'stop') {
        // A kind of stop: along the drive, so it is on the way.
        if (!start || !destination) {
          return { invalid: 'A type of place for a stop is searched along the route: settle the start and destination first, then pass their ids as start and destination.' }
        }
        const trip = resolveTrip({ start, stops: [], destination }, ctx)
        if ('invalid' in trip) return trip
        const route = await findRoute(routes, trip.request, trip.destination, ctx)
        ctx.spend()
        found = await places.searchAlongRoute({ text: query, path: route.path, near: trip.request.from }, ctx.signal)
        searchedNear = `along the route from ${trip.request.from.label} to ${trip.destination.name}`
      } else {
        let at: Centre
        if (placeIs === 'type' && slot === 'destination') {
          // A kind of destination: around where the trip starts.
          if (!start) return { invalid: 'A type of place for the destination is searched around the start: settle the start first, then pass its id as start.' }
          const point = tripPoint(start, ctx)
          if ('invalid' in point) return point
          at = point
        } else {
          // A name in any slot, or a kind of start: the person's area. A named place is a fixed place.
          at = personArea(ctx, defaultArea)
        }
        ctx.spend()
        found = await places.searchPlaces({ text: query, near: at.point }, ctx.signal)
        searchedNear = at.label
      }

      const shown = wheelchairParking ? found.filter((p) => p.wheelchairParking) : found
      return {
        output: {
          // straightLineKm is measured from here: the start of the route for an along-the-route search.
          searchedNear,
          places: describePlaces(shown, ctx.places),
          ...(wheelchairParking && { leftOutWithoutConfirmedWheelchairParking: found.length - shown.length }),
        },
      }
    },
  })
