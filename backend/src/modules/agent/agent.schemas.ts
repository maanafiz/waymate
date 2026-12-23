import { z } from 'zod'
import { coordinates, hhmm, placeName, placeResult, stopMinutes, tripRequestSchema } from '../../shared/schemas.js'
import { draftPlace } from '../../shared/tripDraft.js'

const MAX_MESSAGE = 1000
/** The chat screen cuts longer text anyway. */
export const MAX_REPLY = 4000

/** The most places Mate offers to choose from. */
export const MAX_CHOICES = 5
/** The most places the client sends back with a message. */
export const MAX_KNOWN_PLACES = 10
/** The most questions on one card. */
export const MAX_QUESTIONS = 9
/** The most stops a trip has. */
const MAX_STOP_INDEX = 7

/** Which part of the trip a place is for. */
export const placeSlot = z.enum(['start', 'destination', 'stop'])
export type PlaceSlot = z.infer<typeof placeSlot>
/** A stop's position among the stops, from 0. */
export const stopIndex = z.number().int().min(0).max(MAX_STOP_INDEX)
/** What a question on the card is about: a part of the trip, or when it runs. */
export const questionSlot = z.enum(['start', 'destination', 'stop', 'time'])
export type QuestionSlot = z.infer<typeof questionSlot>

/** A place the person picked on the place choices card, sent with the next message. */
const placeChoice = z.object({ slot: placeSlot, stopIndex: stopIndex.optional(), placeId: z.string().min(1).max(500) })
export type PlaceChoice = z.infer<typeof placeChoice>

/** A place Mate found earlier in this conversation. The client keeps it and sends it back, so it can be used again without searching. */
const knownPlace = draftPlace
export type KnownPlace = z.infer<typeof knownPlace>

/** When the trip runs: leaving now or at a time, or arriving by a time. */
const timeAnchor = z.discriminatedUnion('type', [
  z.object({ type: z.literal('leave'), at: z.union([z.literal('now'), hhmm]) }),
  z.object({ type: z.literal('arriveBy'), time: hhmm }),
])
export type TimeAnchor = z.infer<typeof timeAnchor>

/** Times the person set on the trip times card, sent with the message that confirms them. */
const confirmedTimes = z.object({
  stops: z.array(z.object({ placeId: z.string().min(1).max(500), minutes: stopMinutes })).max(8).default([]),
  anchor: timeAnchor.optional(),
})
export type ConfirmedTimes = z.infer<typeof confirmedTimes>

/** The conversation a "Start over" deletes. */
export const conversationParam = z.object({ conversationId: z.uuid() })

export const chatRequest = z.object({
  conversationId: z.uuid(),
  message: z.string().trim().min(1).max(MAX_MESSAGE),
  /** Where the user is now. */
  location: coordinates.optional(),
  /** The user's local time with its offset, e.g. 2026-12-21T14:05:00-03:30. */
  now: z.iso.datetime({ offset: true }).optional(),
  places: z.array(knownPlace).max(MAX_KNOWN_PLACES).optional(),
  /** Set by the trip times card's Confirm. */
  tripTimes: confirmedTimes.optional(),
  /** Set by the place choices card: what the person picked, one per question. */
  placeChoices: z.array(placeChoice).max(MAX_QUESTIONS).optional(),
}).superRefine((req, ctx) => {
  // A pick must be one of the places the client sent back: the card only offers places from this conversation.
  const known = new Set((req.places ?? []).map((p) => p.placeId))
  req.placeChoices?.forEach((choice, i) => {
    if (!known.has(choice.placeId)) ctx.addIssue({ code: 'custom', path: ['placeChoices', i, 'placeId'], message: 'Not one of the places sent with this message' })
  })
})

const textPart = z.object({ type: z.literal('text'), text: z.string().min(1).max(MAX_REPLY) })
/**
 * One question on the card. With places, the person taps one. Without (`about` set), they type the answer:
 * a place for a part of the trip, or a time.
 */
const placeQuestion = z
  .object({
    /** "start", "destination", "stop-<index>" or "time": unique on the card. */
    id: z.string().min(1).max(20),
    /** Unset only on a question about the time. */
    slot: placeSlot.optional(),
    stopIndex: stopIndex.optional(),
    /** Set on a question the person answers by typing. */
    about: questionSlot.optional(),
    question: z.string().min(1).max(MAX_REPLY),
    places: z.array(placeResult).max(MAX_CHOICES),
  })
  .refine((q) => (q.about ? q.places.length === 0 : q.places.length > 0 && q.slot !== undefined), 'A question has places to tap, or is typed')
/** Questions for the person, one per part of the trip, in slot order: places to tap, or answers to type. */
const placeChoicesPart = z.object({
  type: z.literal('place-choices'),
  questions: z.array(placeQuestion).min(1).max(MAX_QUESTIONS),
  /** Who the places come from, e.g. "google". */
  source: z.string(),
})
/** The times a trip still needs: every stop, with what is known or an estimate, and when it runs. Null where the person must choose. */
const tripTimesPart = z.object({
  type: z.literal('trip-times'),
  stops: z.array(z.object({ placeId: z.string().min(1).max(500), name: placeName, minutes: stopMinutes })).max(8),
  anchor: z.discriminatedUnion('type', [
    z.object({ type: z.literal('leave'), at: z.union([z.literal('now'), hhmm]).nullable() }),
    z.object({ type: z.literal('arriveBy'), time: hhmm.nullable() }),
  ]),
})

/** Worked out in code from the route, the stop times and the person's clock. */
const arrivalCheck = z.object({
  /** When the trip arrives, leaving at the planned time. */
  at: z.iso.datetime({ offset: true }),
  /** The planned departure, when it is not now. */
  leaveAt: z.iso.datetime({ offset: true }).optional(),
  /** With an arrive-by time and no departure time: the latest the trip can leave. */
  leaveBy: z.iso.datetime({ offset: true }).optional(),
  /** How much of the time is spent stopped. An estimate unless the person said how long. */
  stopMinutes: z.number().int().min(0),
  /** With an "arrive by" time, one of these two. */
  spareMinutes: z.number().int().min(0).optional(),
  lateMinutes: z.number().int().min(1).optional(),
})
export type ArrivalCheck = z.infer<typeof arrivalCheck>

const tripPlanPart = z.object({
  type: z.literal('trip-plan'),
  /** The draft behind the card: Start sends it to POST /api/trips/{id}/start. */
  tripId: z.uuid().optional(),
  request: tripRequestSchema,
  /** When the trip leaves. */
  departAt: z.iso.datetime({ offset: true }).optional(),
  /** Left out when the person's local time is unknown or the route could not be checked. */
  arrival: arrivalCheck.optional(),
})

/** Matches the chat screen's reply shape (frontend/src/domain/chat.ts). */
export const chatReply = z.object({
  parts: z.array(z.discriminatedUnion('type', [textPart, placeChoicesPart, tripTimesPart, tripPlanPart])).min(1),
  /** For the client to send back with its next message. */
  places: z.array(knownPlace).max(MAX_KNOWN_PLACES).optional(),
})

export type ChatRequest = z.infer<typeof chatRequest>
export type ChatReply = z.infer<typeof chatReply>

/** The `error` event's data. */
export interface ChatError {
  code: string
  message: string
  /** Where they were going, when the turn got as far as a route. */
  destination?: KnownPlace
}
