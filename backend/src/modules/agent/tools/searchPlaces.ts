// search_places: real places for a name, an address or a kind of place, searched around the point that fits the trip.
import { z } from 'zod'
import type { PlaceCandidate, PlaceProvider } from '../../../providers/placeProvider.js'
import type { RouteProvider } from '../../../providers/routeProvider.js'
import type { LatLng } from '../../../shared/geo.js'
import { HERE, type PlaceRegistry } from '../placeRegistry.js'
import { findRoute, resolveTrip } from '../tripPlanning.js'
import { defineTool, type RunContext, type ToolOutcome } from './registry.js'

const PLACE = 'a place id (p1, p2, ...) from an earlier tool result or the CONTEXT, or "here" for where the person is now'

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

const args = z
  .object({
    query: z.string().trim().min(2).max(200).describe('A name, an address or a kind of place, as the person said it, e.g. "Avalon Mall", "25 Wadland Crescent", "salon"'),
    near: z
      .string()
      .optional()
      .describe(`Where to look around: ${PLACE}. Leave out to look around the person, which needs startLocation to be available. Not with alongRoute`),
    alongRoute: z
      .object({
        from: z.string().describe(`Where the trip starts: ${PLACE}`),
        to: z.string().describe(`Where the trip ends: ${PLACE}`),
      })
      .optional()
      .describe('Look along the drive between two places instead of around one, for a stop on the way. Not with near'),
    wheelchairParking: z
      .boolean()
      .default(false)
      .describe('Only places confirmed to have wheelchair-accessible parking; the result says how many others it left out'),
  })
  .refine((a) => !(a.near && a.alongRoute), { message: 'Give near or alongRoute, not both' })

/** The point to search around, and how to name it to the model. */
function centre(id: string, ctx: RunContext): { point: LatLng; label: string } | Extract<ToolOutcome, { invalid: string }> {
  if (id === HERE) {
    const here = ctx.places.location
    return here ? { point: here, label: 'the person' } : { invalid: "The person's location is not available. Search around a place the person named instead, or ask where they are." }
  }
  const place = ctx.places.get(id)
  return place ? { point: { lat: place.lat, lng: place.lng }, label: place.name } : ctx.places.refuse(id)
}

export const searchPlaces = (places: PlaceProvider, routes: RouteProvider) =>
  defineTool({
    name: 'search_places',
    description:
      'Find real places for a name, an address or a kind of place. Use it for every place in a trip that has no id yet; it does not plan routes or times. ' +
      'Where to look: for the start, only when startLocation is available, leave out near to search around the person (when it is not, the start is a place the person named, or ask them); ' +
      'for the destination, near the start; for a named stop, near the start; for a kind of stop ("gas", "coffee"), alongRoute from the start to the destination, once both are settled. ' +
      'Without the person\'s location and without near or alongRoute, results can be anywhere, in any country. ' +
      'Returns searchedNear and up to 5 places, each with an id (p1, p2, ...) you can use from your next step on. Closed places are left out, and so are transit stops unless the query asks for transit. ' +
      'Then: no places, tell the person or try one clearer query; one clear match, use it without asking; several, let the person choose with ask_user. ' +
      'A place clearly far from the trip (a large straightLineKm, or an address in another city or country) is not what they mean: leave it out, and if nothing near is left, ask which city or area they mean. ' +
      'Do not assume: results favour places near where you look but are not sorted by distance; compare straightLineKm, a straight line from where you looked (for alongRoute, from the start), not by road. ' +
      'A place has wheelchair-accessible parking only where wheelchairParking is true. There is nothing on opening hours or how busy a place is.',
    status: 'Searching for places…',
    args,
    async run({ query, near, alongRoute, wheelchairParking }, ctx) {
      let found: PlaceCandidate[]
      let searchedNear: string
      if (alongRoute) {
        const trip = resolveTrip({ from: alongRoute.from, stops: [], to: alongRoute.to }, ctx)
        if ('invalid' in trip) return trip
        const route = await findRoute(routes, trip.request, trip.destination, ctx)
        ctx.spend()
        found = await places.searchAlongRoute({ text: query, path: route.path, near: trip.request.from }, ctx.signal)
        searchedNear = `along the route from ${trip.request.from.label} to ${trip.destination.name}`
      } else {
        const at = near ? centre(near, ctx) : ctx.places.location ? { point: ctx.places.location, label: 'the person' } : null
        if (at && 'invalid' in at) return at
        ctx.spend()
        found = await places.searchPlaces({ text: query, ...(at && { near: at.point }) }, ctx.signal)
        searchedNear = at ? at.label : 'anywhere, in any country (the person\'s location is not known)'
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
