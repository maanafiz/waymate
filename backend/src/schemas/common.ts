import { z } from 'zod'

export const placeName = z.string().trim().min(1).max(200)
export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm')
export const isoDate = z.iso.date()

/** A place the client already located. "Current location" is a place with the GPS fix. */
export const place = z.object({
  label: placeName,
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
})
export type Place = z.infer<typeof place>

/** The start of a trip. `gps` is true when it is the device's fix; the label is then its street address. */
export const fromPlace = place.extend({ gps: z.boolean().default(false) })

/** What the client asks for: places with coordinates. The server never looks places up. */
export const tripRequestSchema = z.object({
  from: fromPlace,
  stops: z.array(place).max(8).default([]),
  to: place,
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
