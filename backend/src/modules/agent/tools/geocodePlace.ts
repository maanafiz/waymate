// geocode_place: turn a named place into verified candidates from the place provider.
import { z } from 'zod'
import type { PlaceCandidate, PlaceProvider } from '../../../providers/placeProvider.js'
import type { PlaceRegistry } from '../placeRegistry.js'
import { defineTool } from './registry.js'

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

export const geocodePlace = (provider: PlaceProvider) =>
  defineTool({
    name: 'geocode_place',
    description:
      'Find real places for a name or an address, nearest first when the person\'s location is known. Returns up to 5, each with an id (p1, p2, ...). ' +
      'A named place needs an id from here before it can be a start, a stop or a destination in another tool. The ids can be used from your next step on.',
    status: 'Searching for places…',
    args: z.object({ query: z.string().trim().min(2).max(200).describe('What to search for, e.g. "Avalon Mall"') }),
    async run({ query }, ctx) {
      ctx.spend()
      const found = await provider.searchPlaces({ text: query, near: ctx.places.location }, ctx.signal)
      return { output: { places: describePlaces(found, ctx.places) } }
    },
  })
