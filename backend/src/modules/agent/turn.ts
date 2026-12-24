import type { LatLng } from '../../shared/geo.js'
import type { DraftPlace, TripDraft } from '../../shared/tripDraft.js'
import type { PlacePick, PlaceSlot, QuestionSlot, ReplyPart } from './agent.schemas.js'
import type { Maps } from './maps.js'
import type { PlaceRegistry } from './placeRegistry.js'
import type { Clock } from './time.js'

/** What a search found. `far`: nothing within 50 km. */
export type Match = 'one' | 'several' | 'far' | 'none'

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
  /** What to ask for before the trip is ready: in words for the AI, and as a question for when the AI forgets to ask. */
  needs: { slot: QuestionSlot; text: string; question: string }[]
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
  /** Places the person just tapped. */
  readonly picked: PlacePick[]
  /** Tells the person what Mate is doing. */
  status(text: string): void

  /** As changed so far. Saved only when the turn succeeds. */
  trip: TripDraft
  plan?: TripPlan
  /** The person's words for a time that code could not read. */
  unclearTimes: { leaveAt?: string; arriveBy?: string }
  /** Times from this message that have passed or cannot be read. Only the person can take them back. */
  readonly mustAsk: Set<'leaveAt' | 'arriveBy'>
  /** The latest search for the start and the destination, and every search for a stop. */
  searches: Map<string, Search>
  /** A reply was sent back once already. */
  sentBack: boolean
  /** Set by the reply tool: the turn is over. */
  answer?: { text: string; questions?: Extract<ReplyPart, { type: 'place-choices' }> }
}

export const tripPlaces = ({ start, destination, stops }: TripDraft): DraftPlace[] =>
  [start, destination, ...stops].filter((p) => p !== undefined)

export const isInTrip = (place: DraftPlace, trip: TripDraft) => tripPlaces(trip).some((p) => p.placeId === place.placeId)
