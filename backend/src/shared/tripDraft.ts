// The trip Mate is planning in one conversation: saved between messages and changed only by the agent's tools.
// The agent module owns the planning; the trips module only stores it (the trips table, status 'draft').
import { z } from 'zod'
import { coordinates, hhmm, placeName, stopMinutes } from './schemas.js'

/** What a stop is for. It sets the stop's estimate when the person gave no time. */
export const stopPurpose = z.enum(['fuel', 'coffee', 'pharmacy', 'grocery', 'food', 'other'])
export type StopPurpose = z.infer<typeof stopPurpose>

/** A real place, as a place search found it. "here" as a stop or destination is saved as one, with placeId "here". */
export const draftPlace = z.object({
  placeId: z.string().min(1).max(500),
  name: placeName,
  address: z.string().max(500),
  ...coordinates.shape,
})
export type DraftPlace = z.infer<typeof draftPlace>

export const tripDraft = z.object({
  /** "here" follows the person: it is where they are on each message. */
  start: z.union([z.literal('here'), draftPlace]).optional(),
  stops: z
    .array(
      z.object({
        place: draftPlace,
        purpose: stopPurpose,
        /** As the person said it. Unset: the estimate for the purpose is used. */
        minutes: stopMinutes.optional(),
      }),
    )
    .max(8),
  destination: draftPlace.optional(),
  /** HH:mm on the person's clock. With no time at all, they leave now. */
  leaveAt: hhmm.optional(),
  arriveBy: hhmm.optional(),
  /** A time they mentioned but not exactly ("this afternoon"). */
  vagueTime: z.object({ about: z.enum(['leave', 'arrive']), said: z.string().trim().min(1).max(100) }).optional(),
})
export type TripDraft = z.infer<typeof tripDraft>

/** Where drafts are kept: one per conversation. The trips module implements it. */
export interface TripDraftStore {
  /** The draft and its trip id, or null when this conversation has none. */
  get(userId: string, conversationId: string): Promise<{ id: string; draft: TripDraft } | null>
  /** Creates or replaces the conversation's draft. Returns its trip id. */
  save(userId: string, conversationId: string, draft: TripDraft): Promise<string>
  /** Deletes the conversation's draft, if it has one. A trip already started from it is not touched. */
  remove(userId: string, conversationId: string): Promise<void>
}
