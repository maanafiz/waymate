import type { LatLng } from '../core/lib/geo.js'
import type { RouteStep, TripRequest } from '../shared/schemas.js'

export type { RouteStep }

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
  origin: { label: string; lat: number; lng: number }
  /** Every place after the start, in order. The last one is the destination. */
  stops: ComputedStop[]
  path: LatLng[]
  totalKm: number
  totalMinutes: number
  source: string
}

/** Throws NoRouteError (core/errors) when no driving route exists, UpstreamError when the provider fails. */
export interface RouteProvider {
  computeRoute(req: TripRequest, signal?: AbortSignal): Promise<ComputedRoute>
}
