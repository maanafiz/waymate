import type { ComputedRoute } from '../../providers/routeProvider.js'
import { toLegFields } from '../../shared/schemas.js'
import type { RoutePreview } from './routing.schemas.js'

// The provider's route -> the preview API shape. No rules here.

export const toRoutePreview = (route: ComputedRoute): RoutePreview => ({
  origin: { label: route.origin.label, lat: route.origin.lat, lng: route.origin.lng },
  legs: route.stops.map((s) => ({ ...toLegFields(s), steps: s.steps })),
  path: route.path,
  totalKm: route.totalKm,
  totalMinutes: route.totalMinutes,
  source: route.source,
})
