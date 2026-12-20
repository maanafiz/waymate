import { Router } from 'express'
import { tripRequestSchema } from '../schemas/common.js'
import { routePreview } from '../schemas/trip.js'
import { requestSignal } from '../lib/requestSignal.js'
import { routeCostLimit } from '../middleware/rateLimit.js'
import { routeProvider } from '../services/currentProvider.js'

export const routesRouter = Router()

/** Work out a route without saving anything. */
routesRouter.post('/preview', routeCostLimit, async (req, res) => {
  const route = await routeProvider.computeRoute(tripRequestSchema.parse(req.body), requestSignal(req, res))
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
