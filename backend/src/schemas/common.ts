import { z } from 'zod'

export const placeName = z.string().trim().min(1).max(200)
export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm')
export const isoDate = z.iso.date()

/** What the client asks for: places only. The server works out the route. */
export const tripRequestSchema = z.object({
  /** null means "use current location" */
  from: placeName.nullable().default(null),
  to: placeName,
  stops: z.array(placeName).max(8).default([]),
  arriveBy: hhmm.optional(),
})
export type TripRequest = z.infer<typeof tripRequestSchema>

export const latLng = z.object({ lat: z.number(), lng: z.number() })

export const routeStepSchema = z.object({
  instruction: z.string(),
  maneuver: z.enum(['left', 'right', 'straight', 'uturn', 'arrive']),
  street: z.string().optional(),
  distanceM: z.number(),
  minutes: z.number(),
  /** Index into the route-level path where this step starts. */
  pathIndex: z.number().int(),
})
