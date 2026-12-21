import { z } from 'zod'
import { coordinates, placeName, placeResult, tripRequestSchema } from '../../shared/schemas.js'

export const MAX_MESSAGE = 1000
/** The chat screen cuts longer text anyway. */
export const MAX_REPLY = 4000

/** The most places Mate offers to choose from. */
export const MAX_CHOICES = 5
/** The most places the client sends back with a message. */
export const MAX_KNOWN_PLACES = 10

/** A place Mate found earlier in this conversation. The client keeps it and sends it back, so it can be used again without searching. */
export const knownPlace = z.object({
  placeId: z.string().min(1).max(500),
  name: placeName,
  address: z.string().max(500),
  ...coordinates.shape,
})
export type KnownPlace = z.infer<typeof knownPlace>

export const chatRequest = z.object({
  conversationId: z.uuid(),
  message: z.string().trim().min(1).max(MAX_MESSAGE),
  /** Where the user is now. */
  location: coordinates.optional(),
  /** The user's local time with its offset, e.g. 2026-12-21T14:05:00-03:30. */
  now: z.iso.datetime({ offset: true }).optional(),
  places: z.array(knownPlace).max(MAX_KNOWN_PLACES).optional(),
})

const textPart = z.object({ type: z.literal('text'), text: z.string().min(1).max(MAX_REPLY) })
const placeChoicesPart = z.object({
  type: z.literal('place-choices'),
  question: z.string().min(1).max(MAX_REPLY),
  places: z.array(placeResult).min(1).max(MAX_CHOICES),
  /** Who the places come from, e.g. "google". */
  source: z.string(),
})
/** Worked out in code from the route, the stop times and the person's clock, assuming they leave now. */
export const arrivalCheck = z.object({
  at: z.iso.datetime({ offset: true }),
  /** How much of the time is spent stopped. An estimate unless the person said how long. */
  stopMinutes: z.number().int().min(0),
  /** With an "arrive by" time, one of these two. */
  spareMinutes: z.number().int().min(0).optional(),
  lateMinutes: z.number().int().min(1).optional(),
})
export type ArrivalCheck = z.infer<typeof arrivalCheck>

const tripPlanPart = z.object({
  type: z.literal('trip-plan'),
  request: tripRequestSchema,
  /** When the trip leaves. */
  departAt: z.iso.datetime({ offset: true }).optional(),
  /** Left out when the person's local time is unknown or the route could not be checked. */
  arrival: arrivalCheck.optional(),
})

/** Matches the chat screen's reply shape (frontend/src/domain/chat.ts). */
export const chatReply = z.object({
  parts: z.array(z.discriminatedUnion('type', [textPart, placeChoicesPart, tripPlanPart])).min(1),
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
