// The trip Mate is planning in one conversation: saved between messages and changed only by the agent's tools.
// The agent module owns the planning; the trips module only stores it (the trips table, status 'draft').
import { z } from 'zod'
import { coordinates, placeName, stopMinutes } from './schemas.js'

/** A real place, as a place search found it. */
export const draftPlace = z.object({
  placeId: z.string().min(1).max(500),
  name: placeName,
  address: z.string().max(500),
  ...coordinates.shape,
})
export type DraftPlace = z.infer<typeof draftPlace>

export const tripDraft = z.object({
  /** Unset: they start where they are. */
  start: draftPlace.optional(),
  destination: draftPlace.optional(),
  /** `minutes` is set only when the person said how long. */
  stops: z.array(draftPlace.extend({ minutes: stopMinutes.optional() })).max(8),
  /** Unset: they leave now, or in time for `arriveBy`. */
  leaveAt: z.iso.datetime().optional(),
  arriveBy: z.iso.datetime().optional(),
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
