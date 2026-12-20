import type { LatLng } from '../lib/polyline.js'
import type { TripRequest } from '../schemas/common.js'
import type { z } from 'zod'
import type { routeStepSchema } from '../schemas/common.js'

export type RouteStep = z.infer<typeof routeStepSchema>

export interface ComputedStop {
  label: string
  lat: number
  lng: number
  /** The drive from the previous point to this one. */
  legKm: number
  legMinutes: number
  steps: RouteStep[]
}

/** Our own route shape. Every provider adapter converts into this. */
export interface ComputedRoute {
  /** null label and coords mean the trip starts from the current location. */
  origin: { label: string | null; lat: number | null; lng: number | null }
  /** Every place after the start, in order. The last one is the destination. */
  stops: ComputedStop[]
  path: LatLng[]
  totalKm: number
  totalMinutes: number
  source: string
}

export interface RouteProvider {
  computeRoute(req: TripRequest): Promise<ComputedRoute>
}

/** No driving route exists between the places. */
export class NoRouteError extends Error {
  constructor() {
    super('No driving route found')
    this.name = 'NoRouteError'
  }
}
