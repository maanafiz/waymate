// search_places: real places for the trip. The model says what it looks for and which part of the trip it is for;
// the code decides where to look, so the model never chooses a search area. The trip's start and destination
// come from the conversation's trip.
import { z } from 'zod'
import type { PlaceCandidate, PlaceProvider } from '../../../providers/placeProvider.js'
import type { RouteProvider } from '../../../providers/routeProvider.js'
import { distanceM, type LatLng } from '../../../shared/geo.js'
import { placeSlot } from '../agent.schemas.js'
import { HERE, type PlaceRegistry } from '../placeRegistry.js'
import { purposeOf } from '../stopEstimates.js'
import { findRoute, resolveDraft } from '../tripPlanning.js'
import { defineTool, type RunContext, type ToolOutcome } from './registry.js'

/** Within this distance of the centre, a place is in the first ring. */
const NEAR_KM = 50

/** Which ring the places came from. Along-the-route searches have none. */
export type Ring = 'within 50 km' | 'anywhere'

/** Why a search did not look where it should, as the run log records it; the model gets the sentence. */
type NoteCode = 'no_start'
export const NOTES: Record<NoteCode, string> = {
  no_start: "Not around the start: it is not set, so this searched the person's area.",
}

/** The message when a search has nowhere to look: no location and no start. */
export const NO_CENTRE = "Nowhere to search around: the person's location is not available and the start is not set. Ask where they are starting from."

/** Registers found places and describes them to the model. No coordinates: the model works with ids. */
function describePlaces(found: PlaceCandidate[], places: PlaceRegistry) {
  return found.map((p) => ({
    id: places.add(p),
    name: p.name,
    address: p.address,
    ...(p.distanceM === null ? {} : { straightLineKm: Math.round(p.distanceM / 100) / 10 }),
    purpose: purposeOf(p.type),
    ...(p.wheelchairParking === null ? {} : { wheelchairParking: p.wheelchairParking }),
    ...(p.temporarilyClosed && { temporarilyClosed: true }),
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

/** What the model gets back, and what the run log keeps of it: counts and codes, never places or words. */
function answer(query: string, found: PlaceCandidate[], note: NoteCode | undefined, ring: Ring | undefined, ctx: RunContext, extra = {}): ToolOutcome {
  const described = describePlaces(found, ctx.places)
  const match = matchOf(query, described.map((p) => p.name))
  return {
    output: { ...extra, ...(note && { note: NOTES[note] }), ...(ring && { ring }), match, places: described },
    log: { match, results: described.length, note: note ?? null, ring: ring ?? null },
  }
}

const args = z.object({
  query: z.string().trim().min(2).max(200).describe('As the person said it, e.g. "Avalon Mall", "gas station", "Tim Hortons"'),
  slot: placeSlot.describe('The part of the trip it is for: "start", "destination" or "stop"'),
  wheelchairParking: z.boolean().default(false).describe('Only places confirmed to have wheelchair-accessible parking'),
})

type Centre = { point: LatLng; label: string }

/** The person: their location, when the app has it. */
const personArea = (ctx: RunContext): Centre | undefined => ctx.places.location && { point: ctx.places.location, label: 'the person' }

/** The trip's start, when it is set and can be placed. */
function tripStart(ctx: RunContext): Centre | undefined {
  const { start } = ctx.trip
  if (start === HERE) return personArea(ctx)
  return start && { point: { lat: start.lat, lng: start.lng }, label: start.name }
}

/** Places within the first ring, else whatever the search found: those are "anywhere". Nothing found: once more with no bias. */
async function ringSearch(places: PlaceProvider, query: string, at: Centre, ctx: RunContext): Promise<{ found: PlaceCandidate[]; ring: Ring }> {
  ctx.spend()
  const first = await places.searchPlaces({ text: query, near: at.point }, ctx.signal)
  const near = first.filter((p) => distanceM(at.point, p) <= NEAR_KM * 1000)
  if (near.length) return { found: near, ring: 'within 50 km' }
  // Google's bias is soft, so a far place is already in the first answer: no second call for it.
  if (first.length) return { found: first, ring: 'anywhere' }
  ctx.spend()
  return { found: await places.searchPlaces({ text: query, near: at.point, unbiased: true }, ctx.signal), ring: 'anywhere' }
}

export const searchPlaces = (places: PlaceProvider, routes: RouteProvider) =>
  defineTool({
    name: 'search_places',
    description:
      'Find real places for the trip. Use it for every place that has no id yet. ' +
      'Pass the query as the person said it, whether it is a name or a kind of place, and the slot it is for; the code decides where to look. A stop is searched along the route between the start and destination set with update_trip, or around the person until they are set. ' +
      'Returns match and up to 5 places, each with an id you can use from your next step. ring says where they were found: "within 50 km" of where it looked, or "anywhere" when there was nothing within 50 km, so the places can be far away. ' +
      'Results are not sorted by distance; straightLineKm is a straight line, not by road; wheelchair parking only where wheelchairParking is true.',
    status: 'Searching for places…',
    args,
    async run({ query, slot, wheelchairParking }, ctx) {
      let found: PlaceCandidate[] = []
      let ring: Ring | undefined
      let searchedNear = ''
      let note: NoteCode | undefined
      let along = false

      if (slot === 'stop') {
        // A stop is on the way, so it is searched along the route once there is one.
        const trip = resolveDraft(ctx.trip, ctx)
        if (!('missing' in trip)) {
          const route = await findRoute(routes, trip.request, trip.destination, ctx)
          ctx.spend()
          found = await places.searchAlongRoute({ text: query, path: route.path, near: trip.request.from }, ctx.signal)
          searchedNear = `along the route from ${trip.request.from.label} to ${trip.destination.name}`
          along = found.length > 0
        }
      }

      if (!along) {
        // Around the trip's start for a destination or a stop, around the person for a start, or when there is none.
        const start = slot === 'start' ? undefined : tripStart(ctx)
        if (slot === 'destination' && !ctx.trip.start) note = 'no_start'
        const at = start ?? personArea(ctx)
        if (at) {
          ;({ found, ring } = await ringSearch(places, query, at, ctx))
          searchedNear = at.label
        } else if (slot === 'start') {
          // Naming the start is how the person says where they are: nothing to look around, so look everywhere.
          ctx.spend()
          found = await places.searchPlaces({ text: query }, ctx.signal)
          ring = 'anywhere'
          searchedNear = 'anywhere (the location is not known)'
        } else {
          return { error: NO_CENTRE, retryable: false }
        }
      }

      // The ring is decided before the wheelchair filter, so a far place never stands in for a missing near one.
      const shown = wheelchairParking ? found.filter((p) => p.wheelchairParking) : found
      return answer(query, shown, note, ring, ctx, {
        // straightLineKm is measured from here: the start of the route for an along-the-route search.
        searchedNear,
        ...(wheelchairParking && { leftOutWithoutConfirmedWheelchairParking: found.length - shown.length }),
      })
    },
  })
