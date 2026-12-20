import { z } from 'zod'
import type { LatLng } from '../core/lib/geo.js'

// Contracts shared by more than one module and by the providers. Module-only schemas live in their module.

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

/** What the client asks for: places with coordinates. The route provider's input. */
export const tripRequestSchema = z.object({
  from: fromPlace,
  stops: z.array(place).max(8).default([]),
  to: place,
  arriveBy: hhmm.optional(),
})
export type TripRequest = z.infer<typeof tripRequestSchema>

export const latLng = z.object({ lat: z.number(), lng: z.number() }) satisfies z.ZodType<LatLng>

export const routeStepSchema = z.object({
  instruction: z.string(),
  maneuver: z.enum(['left', 'right', 'straight', 'uturn', 'arrive']),
  street: z.string().optional(),
  distanceM: z.number(),
  minutes: z.number(),
  /** Index into the route-level path where this step starts. */
  pathIndex: z.number().int(),
})
export type RouteStep = z.infer<typeof routeStepSchema>

/** What the form and the chatbot send to place search: the typed text, and where the user is (optional). */
export const placeSearchRequest = z.object({
  text: z.string().trim().min(2).max(200),
  near: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
})
export type PlaceSearchRequest = z.infer<typeof placeSearchRequest>

/** One real place from the place provider. distanceM is straight-line from `near`, or null without it. */
export const placeResult = z.object({
  placeId: z.string(),
  name: z.string(),
  address: z.string(),
  lat: z.number(),
  lng: z.number(),
  distanceM: z.number().nullable(),
})
export type PlaceResult = z.infer<typeof placeResult>
