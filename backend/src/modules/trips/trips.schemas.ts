import { z } from 'zod'
import { hhmm, isoDate, latLng, placeName, routeLeg, stopMinutes, tripRequestSchema } from '../../shared/schemas.js'

// ---------- shared values ----------

export const tripStatus = z.enum(['in_progress', 'completed', 'cancelled'])
export type TripStatus = z.infer<typeof tripStatus>

export const stopKind = z.enum(['stop', 'destination'])
export type StopKind = z.infer<typeof stopKind>

/** A list cursor, decoded: the last trip's date, departure time and id (the keyset). */
export const cursorKey = z.tuple([isoDate, hhmm, z.uuid()])
export type CursorKey = z.infer<typeof cursorKey>

const isoDateTime = z.iso.datetime()

// ---------- requests ----------

export const createTripBody = tripRequestSchema.extend({
  /** A new random uuid per "add trip" action, reused on every retry of it. */
  clientRequestId: z.uuid(),
  name: placeName.optional(),
  /**
   * The user's local date and time of departure. The app always sends both. When missing,
   * the server fills them from its own clock in UTC (both from the same instant and zone).
   */
  date: isoDate.optional(),
  departedAt: hhmm.optional(),
})
export type CreateTripBody = z.infer<typeof createTripBody>

export const replaceTripBody = tripRequestSchema.extend({ name: placeName.optional() })
export type ReplaceTripBody = z.infer<typeof replaceTripBody>

export const patchTripBody = z
  .object({
    name: placeName.optional(),
    status: tripStatus.optional(),
  })
  .refine((b) => b.name !== undefined || b.status !== undefined, {
    message: 'Send at least one of name or status',
  })
export type PatchTripBody = z.infer<typeof patchTripBody>

export const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().optional(),
  /** include=legs adds each trip's origin and legs (no steps), so History needs no per-trip request. */
  include: z.enum(['legs']).optional(),
})

export const idParam = z.object({ id: z.uuid() })
export const stopParams = z.object({ id: z.uuid(), stopId: z.uuid() })

// ---------- responses ----------

export const tripSummary = z.object({
  id: z.uuid(),
  name: z.string(),
  date: isoDate,
  departedAt: hhmm,
  km: z.number(),
  minutes: z.number(),
  from: z.string().nullable(),
  to: z.string(),
  status: tripStatus,
})

/** Where the trip started. All null for trips saved before the start was recorded. */
const originSchema = z.object({
  label: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  gps: z.boolean(),
})

/** A saved trip's leg: the route leg, plus its id, its kind and when it was reached (field order kept for clients). */
const { label: legLabel, ...legFields } = routeLeg.shape
export const legSchema = z.object({
  /** Use this id with the arrive endpoint. */
  id: z.uuid(),
  label: legLabel,
  kind: stopKind,
  ...legFields,
  arrivedAt: isoDateTime.nullable(),
  /** How long the person plans to stay at this stop, in minutes. Null when not given, always null for the destination. */
  plannedMinutes: stopMinutes.nullable(),
})

export const tripDetail = tripSummary.extend({
  arriveBy: hhmm.nullable(),
  origin: originSchema,
  legs: z.array(legSchema),
  path: z.array(latLng),
  routeSource: z.string(),
  endedAt: isoDateTime.nullable(),
  createdAt: isoDateTime,
})

/** A summary, plus origin and legs (without steps) when the list was asked with include=legs. */
export const tripListItem = tripSummary.extend({
  origin: originSchema.optional(),
  legs: z.array(legSchema.omit({ steps: true })).optional(),
  /** The route's shape cut down to about 30 points, for a small drawing on each card. */
  thumb: z.array(latLng).optional(),
})

export const tripList = z.object({
  trips: z.array(tripListItem),
  total: z.number().int(),
  nextCursor: z.string().nullable(),
})

export type TripSummary = z.infer<typeof tripSummary>
export type TripDetail = z.infer<typeof tripDetail>
export type TripListItem = z.infer<typeof tripListItem>
export type TripList = z.infer<typeof tripList>
