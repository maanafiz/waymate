import type { LatLng } from '../../shared/geo.js'
import type { DraftPlace, TripDraft } from '../../shared/tripDraft.js'
import type { PlaceSlot, ReplyPart } from './agent.schemas.js'
import type { Maps } from './maps.js'
import type { PlaceRegistry } from './placeRegistry.js'
import type { Clock } from './time.js'

/** What a search found. `far`: nothing within 50 km. `personal`: a place only the person knows, like home. */
export type Match = 'one' | 'several' | 'far' | 'none' | 'personal'

export interface Search {
  slot: PlaceSlot
  query: string
  match: Match
  places: DraftPlace[]
}

/** The trip after code has checked it. */
export interface TripPlan {
  /** What the AI reads. */
  view: Record<string, unknown>
  noRoad: boolean
  /** What the person sees, once nothing is needed. */
  card?: Extract<ReplyPart, { type: 'trip-plan' }>
}

/** Everything about one message while Mate works on it. The tools read and change it. */
export interface Turn {
  readonly location?: LatLng
  readonly clock: Clock
  readonly signal: AbortSignal
  readonly maps: Maps
  readonly places: PlaceRegistry
  /** The exact times code found in the person's message. */
  readonly heard: number[]
  /** They asked for the nearest place, in this message or the one before. */
  readonly wantsNearest: boolean
  /** Tells the person what Mate is doing. */
  status(text: string): void

  /** As it was when the message came in. */
  readonly savedTrip: TripDraft
  /** As changed so far. Saved only when the turn succeeds. */
  trip: TripDraft
  plan?: TripPlan
  /** The person's words for a time that code could not read. */
  unclearTimes: { leaveAt?: string; arriveBy?: string }
  /** Times from this message that have passed or cannot be read. Only the person can take them back. */
  readonly mustAsk: Set<'leaveAt' | 'arriveBy'>
  /** Times this message gave. One of them replaces the other time of the saved trip; both together are kept. */
  readonly givenTimes: Set<'leaveAt' | 'arriveBy'>
  /** The latest search for the start and the destination, and every search for a stop. A place they tapped counts as a search with one match. */
  searches: Map<string, Search>
  /** They asked for something code cannot check or do, like a quiet place. */
  otherWishes?: boolean
}

export const tripPlaces = ({ start, destination, stops }: TripDraft): DraftPlace[] =>
  [start, destination, ...stops].filter((p) => p !== undefined)

export const isInTrip = (place: DraftPlace, trip: TripDraft) => tripPlaces(trip).some((p) => p.placeId === place.placeId)
