// What the chat screen sends and gets. The replies match frontend/src/domain/chat.ts.
import { z } from 'zod'
import { coordinates, placeResult, tripRequestSchema } from '../../shared/schemas.js'
import { draftPlace, type DraftPlace } from '../../shared/tripDraft.js'
import { MAX_KNOWN_PLACES } from './placeRegistry.js'

/** The chat screen cuts longer text anyway. */
export const MAX_REPLY = 4000
/** The most places to tap under one question. */
export const MAX_CHOICES = 5
/** The most questions on one card: a start, a destination or a time, and the stops. */
export const MAX_QUESTIONS = 9

/** Which part of the trip a place is for. */
export const placeSlot = z.enum(['start', 'destination', 'stop'])
export type PlaceSlot = z.infer<typeof placeSlot>
/** What a question is about. */
export const questionSlot = z.enum([...placeSlot.options, 'time'])
export type QuestionSlot = z.infer<typeof questionSlot>

/** A place the person tapped on the last card. */
const placePick = z.object({ slot: placeSlot, place: draftPlace })
export type PlacePick = z.infer<typeof placePick>

/** The conversation a "Start over" deletes. */
export const conversationParam = z.object({ conversationId: z.uuid() })

export const chatRequest = z.object({
  conversationId: z.uuid(),
  message: z.string().trim().min(1).max(1000),
  /** The person's local time with its offset, e.g. 2026-12-21T14:05:00-03:30. */
  now: z.iso.datetime({ offset: true }),
  /** Where the person is, when they share it. */
  location: coordinates.optional(),
  /** Places Mate found earlier in this conversation, so they can be used without searching again. */
  places: z.array(draftPlace).max(MAX_KNOWN_PLACES).default([]),
  placeChoices: z.array(placePick).max(MAX_QUESTIONS).default([]),
})
export type ChatRequest = z.infer<typeof chatRequest>

const textPart = z.object({ type: z.literal('text'), text: z.string().min(1).max(MAX_REPLY) })

/** What is still open, in the order to settle it. With places, the person taps one. Without, they type the answer. */
const placeChoicesPart = z.object({
  type: z.literal('place-choices'),
  questions: z
    .array(z.object({ slot: questionSlot, label: z.string().min(1), places: z.array(placeResult).max(MAX_CHOICES) }))
    .min(1)
    .max(MAX_QUESTIONS),
  /** Who the places come from, e.g. "google". */
  source: z.string(),
})

/** Worked out in code from the route, the stop times and the person's clock. */
const arrivalCheck = z.object({
  /** When the trip arrives, leaving at the planned time. */
  at: z.iso.datetime(),
  /** With a deadline and no departure time: the latest the trip can leave. */
  leaveBy: z.iso.datetime().optional(),
  /** How much of the trip is spent stopped. */
  stopMinutes: z.number().int().min(0),
  /** With a deadline, one of these two. */
  spareMinutes: z.number().int().min(0).optional(),
  lateMinutes: z.number().int().min(1).optional(),
})
export type ArrivalCheck = z.infer<typeof arrivalCheck>

const tripPlanPart = z.object({
  type: z.literal('trip-plan'),
  /** The draft behind the card: Start sends it to POST /api/trips/{id}/start. */
  tripId: z.uuid().optional(),
  request: tripRequestSchema,
  /** When the trip leaves, if that is not now. */
  departAt: z.iso.datetime().optional(),
  /** Left out when the route could not be checked. */
  arrival: arrivalCheck.optional(),
})

export const chatReply = z.object({
  parts: z.array(z.discriminatedUnion('type', [textPart, placeChoicesPart, tripPlanPart])).min(1),
  /** For the client to send back with its next message. */
  places: z.array(draftPlace).max(MAX_KNOWN_PLACES),
})
export type ChatReply = z.infer<typeof chatReply>
export type ReplyPart = ChatReply['parts'][number]

/** The `error` event's data. */
export interface ChatError {
  code: string
  message: string
  /** Where they were going, when Mate got that far. */
  destination?: DraftPlace
}
