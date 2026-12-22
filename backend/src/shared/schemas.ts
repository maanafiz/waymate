import { z } from 'zod'
import type { LatLng } from './geo.js'

// Contracts shared by more than one module and by the providers. Module-only schemas live in their module.

export const placeName = z.string().trim().min(1).max(200)
export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm')
export const isoDate = z.iso.date()

/** Coordinates sent by a client, range-checked. Every input uses this; outputs use `latLng`. */
export const coordinates = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
})

/** A place the client already located. "Current location" is a place with the GPS fix. */
export const place = z.object({ label: placeName, ...coordinates.shape })
export type Place = z.infer<typeof place>

/** Minutes the person plans to spend at a stop. */
export const stopMinutes = z.number().int().min(0).max(240)

/** A stop on the way: a place, plus how long the person plans to stay (optional). */
export const stopPlace = place.extend({ minutes: stopMinutes.optional() })
export type StopPlace = z.infer<typeof stopPlace>

/** The start of a trip. `gps` is true when it is the device's fix; the label is then its street address. */
export const fromPlace = place.extend({ gps: z.boolean().default(false) })

/** What the client asks for: places with coordinates. The route provider's input. */
export const tripRequestSchema = z.object({
  from: fromPlace,
  stops: z.array(stopPlace).max(8).default([]),
  to: place,
  arriveBy: hhmm.optional(),
})
export type TripRequest = z.infer<typeof tripRequestSchema>

/** A point in a response. No range checks: it comes from the provider or our database, not a client. */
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

/** One leg of a computed route: the drive to `stop`. Route preview sends it as is; a saved trip's leg extends it. */
export const routeLeg = z.object({
  label: z.string(),
  distanceKm: z.number(),
  minutes: z.number(),
  stop: latLng.extend({ label: z.string() }),
  steps: z.array(routeStepSchema),
})
export type RouteLeg = z.infer<typeof routeLeg>

/** The API fields of a leg from a provider stop or a stored stop (both use legKm and legMinutes). */
export const toLegFields = (s: { label: string; lat: number; lng: number; legKm: number; legMinutes: number }) => ({
  label: s.label,
  distanceKm: s.legKm,
  minutes: s.legMinutes,
  stop: { label: s.label, lat: s.lat, lng: s.lng },
})

/** What the form and the chatbot send to place search: the typed text, and where the user is (optional). */
export const placeSearchRequest = z.object({
  text: z.string().trim().min(2).max(200),
  near: coordinates.optional(),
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
