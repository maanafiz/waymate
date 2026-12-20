import { Router, type RequestHandler } from 'express'
import { requestSignal } from '../../core/lib/requestSignal.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import { routePreview, routePreviewRequest } from './routing.schemas.js'

/** Work out a route without saving anything. */
export function createRoutingRouter({ routeProvider, costLimit }: { routeProvider: RouteProvider; costLimit: RequestHandler }) {
  const router = Router()
  router.post('/preview', costLimit, async (req, res) => {
    const route = await routeProvider.computeRoute(routePreviewRequest.parse(req.body), requestSignal(req, res))
    res.json(
      routePreview.parse({
        origin: route.origin,
        legs: route.stops.map((s) => ({
          label: s.label,
          distanceKm: s.legKm,
          minutes: s.legMinutes,
          stop: { label: s.label, lat: s.lat, lng: s.lng },
          steps: s.steps,
        })),
        path: route.path,
        totalKm: route.totalKm,
        totalMinutes: route.totalMinutes,
        source: route.source,
      }),
    )
  })
  return router
}
