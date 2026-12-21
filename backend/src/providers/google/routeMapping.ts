import codec from '@googlemaps/polyline-codec'
import { z } from 'zod'
import type { LatLng } from '../../shared/geo.js'
import type { RouteStep } from '../routeProvider.js'

// The only code that knows Google's response shape (Routes API computeRoutes).

/** Google Routes sends encoded polylines at precision 5. An adapter detail: other providers may differ (Valhalla uses 6). */
const GOOGLE_POLYLINE_PRECISION = 5
const decodeGooglePolyline = (encoded: string): LatLng[] =>
  codec.decode(encoded, GOOGLE_POLYLINE_PRECISION).map(([lat, lng]) => ({ lat, lng }))

const polyline = z.object({ encodedPolyline: z.string() }).optional()

const googleStep = z.object({
  distanceMeters: z.number().optional(),
  staticDuration: z.string().optional(),
  polyline,
  navigationInstruction: z
    .object({ maneuver: z.string().optional(), instructions: z.string().optional() })
    .optional(),
})

const googleLeg = z.object({
  distanceMeters: z.number().optional(),
  duration: z.string().optional(),
  steps: z.array(googleStep).default([]),
})

export const googleResponse = z.object({
  routes: z
    .array(z.object({ legs: z.array(googleLeg).default([]), polyline }))
    .default([]),
})
export type GoogleLeg = z.infer<typeof googleLeg>

const seconds = (d?: string) => (d ? Number.parseFloat(d) || 0 : 0) // "123s" -> 123
const round1 = (n: number) => Math.round(n * 10) / 10
const toMinutes = (d?: string) => round1(seconds(d) / 60)

export function mapManeuver(m?: string): RouteStep['maneuver'] {
  if (!m) return 'straight'
  if (m.includes('UTURN')) return 'uturn'
  if (m.includes('LEFT')) return 'left'
  if (m.includes('RIGHT')) return 'right'
  return 'straight'
}

export interface MappedLeg {
  distanceKm: number
  minutes: number
  steps: RouteStep[]
}

/**
 * Builds our path from the step polylines (so every step's pathIndex is exact),
 * and our legs, each ending with an "arrive" step. Falls back to the route-level
 * polyline when Google sent no step geometry.
 */
export function mapRoute(
  route: z.infer<typeof googleResponse>['routes'][number],
  destinationLabels: string[],
): { path: LatLng[]; legs: MappedLeg[] } {
  const path: LatLng[] = []
  const legs: MappedLeg[] = route.legs.map((leg, li) => {
    const steps: RouteStep[] = leg.steps.map((s) => {
      const points = s.polyline ? decodeGooglePolyline(s.polyline.encodedPolyline) : []
      // Steps share their joining point with the previous one: do not repeat it.
      const last = path.at(-1)
      const joins = !!last && !!points[0] && points[0].lat === last.lat && points[0].lng === last.lng
      const startIndex = points.length ? (joins ? path.length - 1 : path.length) : Math.max(0, path.length - 1)
      path.push(...(joins ? points.slice(1) : points))
      return {
        instruction: s.navigationInstruction?.instructions?.trim() || 'Continue',
        maneuver: mapManeuver(s.navigationInstruction?.maneuver),
        distanceM: Math.round(s.distanceMeters ?? 0),
        minutes: toMinutes(s.staticDuration),
        pathIndex: startIndex,
      }
    })
    steps.push({
      instruction: `Arrive at ${destinationLabels[li] ?? 'your stop'}`,
      maneuver: 'arrive',
      distanceM: 0,
      minutes: 0,
      pathIndex: 0, // fixed below once the path is complete
    })
    return {
      distanceKm: round1((leg.distanceMeters ?? 0) / 1000),
      minutes: Math.max(1, Math.round(seconds(leg.duration) / 60)),
      steps,
    }
  })

  const usedFallback = path.length < 2 && !!route.polyline
  const finalPath = usedFallback ? decodeGooglePolyline(route.polyline!.encodedPolyline) : path
  const lastIndex = Math.max(0, finalPath.length - 1)
  legs.forEach((leg) => {
    leg.steps.forEach((s) => (s.pathIndex = usedFallback ? 0 : Math.min(s.pathIndex, lastIndex)))
  })
  // "Arrive" sits where the leg ends: the start of the next leg's first step, or the path end.
  legs.forEach((leg, i) => {
    const arrive = leg.steps.at(-1)!
    const next = legs[i + 1]?.steps[0]
    arrive.pathIndex = next ? next.pathIndex : lastIndex
  })
  return { path: finalPath, legs }
}
