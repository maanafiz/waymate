import { z } from 'zod'
import { hhmm, isoDate, latLng, placeName, routeStepSchema, tripRequestSchema } from './common.js'

// ---------- requests ----------

export const createTripBody = tripRequestSchema.extend({
  /** A new random uuid per "add trip" action, reused on every retry of it. */
  clientRequestId: z.uuid(),
  name: placeName.optional(),
  /** Local date and time of departure. Default to the server's clock. */
  date: isoDate.optional(),
  departedAt: hhmm.optional(),
})
export type CreateTripBody = z.infer<typeof createTripBody>

export const replaceTripBody = tripRequestSchema.extend({ name: placeName.optional() })
export type ReplaceTripBody = z.infer<typeof replaceTripBody>

export const patchTripBody = z
  .object({
    name: placeName.optional(),
    status: z.enum(['in_progress', 'completed', 'cancelled']).optional(),
  })
  .refine((b) => b.name !== undefined || b.status !== undefined, {
    message: 'Send at least one of name or status',
  })

export const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().optional(),
  /** include=legs adds each trip's origin and legs (no steps), so History needs no per-trip request. */
  include: z.enum(['legs']).optional(),
})

export const idParam = z.object({ id: z.uuid() })
export const stopParams = z.object({ id: z.uuid(), stopId: z.uuid() })

// ---------- responses ----------

const status = z.enum(['in_progress', 'completed', 'cancelled'])

export const tripSummary = z.object({
  id: z.uuid(),
  name: z.string(),
  date: z.string(),
  departedAt: z.string(),
  km: z.number(),
  minutes: z.number(),
  from: z.string().nullable(),
  to: z.string(),
  status,
})

export const legSchema = z.object({
  /** Use this id with the arrive endpoint. */
  id: z.uuid(),
  label: z.string(),
  kind: z.enum(['stop', 'destination']),
  distanceKm: z.number(),
  minutes: z.number(),
  stop: latLng.extend({ label: z.string() }),
  steps: z.array(routeStepSchema),
  arrivedAt: z.string().nullable(),
})

export const tripDetail = tripSummary.extend({
  arriveBy: z.string().nullable(),
  origin: z.object({
    label: z.string().nullable(),
    lat: z.number().nullable(),
    lng: z.number().nullable(),
    gps: z.boolean(),
  }),
  legs: z.array(legSchema),
  path: z.array(latLng),
  routeSource: z.string(),
  endedAt: z.string().nullable(),
  createdAt: z.string(),
})

const originSchema = z.object({
  label: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  gps: z.boolean(),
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

export const routePreview = z.object({
  origin: z.object({
    label: z.string().nullable(),
    lat: z.number().nullable(),
    lng: z.number().nullable(),
  }),
  legs: z.array(legSchema.omit({ id: true, kind: true, arrivedAt: true })),
  path: z.array(latLng),
  totalKm: z.number(),
  totalMinutes: z.number(),
  source: z.string(),
})

export type TripDetail = z.infer<typeof tripDetail>
export type TripSummary = z.infer<typeof tripSummary>
