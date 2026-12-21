import { Router, type RequestHandler } from 'express'
import { requestSignal } from '../../core/http/requestSignal.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import { toRoutePreview } from './routing.mapper.js'
import { routePreview, routePreviewRequest } from './routing.schemas.js'

/** Work out a route without saving anything. */
export function createRoutingRouter({ routeProvider, costLimit }: { routeProvider: RouteProvider; costLimit: RequestHandler }) {
  const router = Router()
  router.post('/preview', costLimit, async (req, res) => {
    const route = await routeProvider.computeRoute(routePreviewRequest.parse(req.body), requestSignal(req, res))
    res.json(routePreview.parse(toRoutePreview(route)))
  })
  return router
}
