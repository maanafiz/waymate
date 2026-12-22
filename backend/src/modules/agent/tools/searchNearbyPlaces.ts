// search_nearby_places: fuel, cafes, pharmacies near the person or on the way to a destination.
import { z } from 'zod'
import type { PlaceProvider } from '../../../providers/placeProvider.js'
import type { RouteProvider } from '../../../providers/routeProvider.js'
import { HERE } from '../placeRegistry.js'
import { describePlaces } from './geocodePlace.js'
import { defineTool } from './registry.js'
import { findRoute, resolveTrip } from '../tripPlanning.js'

export const searchNearbyPlaces = (places: PlaceProvider, routes: RouteProvider) =>
  defineTool({
    name: 'search_nearby_places',
    description:
      'Find a kind of place, such as fuel, coffee or a pharmacy. With a destination, searches along the route there; without one, near the person. Returns up to 5 with their ids.',
    status: 'Searching for places…',
    args: z.object({
      query: z.string().trim().min(2).max(200).describe('What to look for, e.g. "gas station"'),
      destination: z
        .string()
        .optional()
        .describe('Where they are going, to search on the way: a place id (p1, p2, ...) from an earlier tool result or the CONTEXT. If it has no id yet, call geocode_place first'),
      from: z.string().default(HERE).describe('Where that trip starts: "here" for where the person is now, or a place id from an earlier tool result or the CONTEXT'),
      wheelchairParking: z.boolean().default(false).describe('Only places with wheelchair-accessible parking'),
    }),
    async run({ query, destination, from, wheelchairParking }, ctx) {
      const near = ctx.places.location
      let found
      if (destination) {
        const trip = resolveTrip({ from, stops: [], to: destination }, ctx)
        if ('invalid' in trip) return trip
        const route = await findRoute(routes, trip.request, trip.destination, ctx)
        ctx.spend()
        found = await places.searchAlongRoute({ text: query, path: route.path, near: trip.request.from }, ctx.signal)
      } else {
        if (!near) return { error: "The person's location is not available. Give a destination, or name the area in geocode_place.", retryable: false }
        ctx.spend()
        found = await places.searchPlaces({ text: query, near }, ctx.signal)
      }

      const shown = wheelchairParking ? found.filter((p) => p.wheelchairParking) : found
      return {
        output: {
          searched: destination ? 'along the route' : 'near the person',
          places: describePlaces(shown, ctx.places),
          ...(wheelchairParking && { leftOutWithoutConfirmedWheelchairParking: found.length - shown.length }),
        },
      }
    },
  })
