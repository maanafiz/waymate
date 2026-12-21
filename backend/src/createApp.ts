import cors from 'cors'
import express from 'express'
import swaggerUi from 'swagger-ui-express'
import type { Config } from './core/config/env.js'
import { createDatabase } from './core/db/kysely.js'
import type { Pool } from './core/db/pool.js'
import { createCurrentUser } from './core/auth/currentUser.js'
import { errorHandler, notFoundHandler } from './core/middleware/errorHandler.js'
import { createRateLimits } from './core/middleware/rateLimit.js'
import { createRequestLogger, type Logger } from './core/logger.js'
import { buildOpenApiDocument } from './docs/openapi.js'
import { createHealthRouter } from './modules/health/health.routes.js'
import { createPlacesRouter } from './modules/places/places.routes.js'
import { createRoutingRouter } from './modules/routing/routing.routes.js'
import { createTripsRepository } from './modules/trips/trips.repository.js'
import { createTripsRouter } from './modules/trips/trips.routes.js'
import { createTripsService } from './modules/trips/trips.service.js'
import type { Providers } from './providers/index.js'

/** Everything the app needs from outside. Production builds these in deps.ts; tests pass fakes. */
export type AppDeps = Providers & {
  config: Pick<Config, 'FRONTEND_ORIGIN'>
  pool: Pool
  logger: Logger
}

/** The composition root: wires modules to their dependencies. Builds nothing from the environment itself. */
export function createApp({ config, pool, logger, routeProvider, placeProvider }: AppDeps) {
  const limits = createRateLimits()
  const openApiDocument = buildOpenApiDocument()
  const trips = createTripsService({ repo: createTripsRepository(createDatabase(pool)), routeProvider })

  const app = express()
  app.disable('x-powered-by')
  app.use(createRequestLogger(logger))
  app.use(cors({ origin: config.FRONTEND_ORIGIN, credentials: true }))
  app.use(express.json({ limit: '100kb' }))

  app.use('/api/health', createHealthRouter())
  // The API docs are public like health: they sit before the stubbed auth.
  app.get('/api/docs/openapi.json', (_req, res) => {
    res.json(openApiDocument)
  })
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument, { customSiteTitle: 'Waymate API' }))
  // Everything below acts as the stubbed demo user (see core/auth/currentUser.ts).
  app.use('/api', createCurrentUser(pool), limits.general)
  app.use('/api/places', createPlacesRouter({ placeProvider }))
  app.use('/api/routes', createRoutingRouter({ routeProvider, costLimit: limits.routeCost }))
  app.use('/api/trips', createTripsRouter({ trips, createLimit: limits.createTrip }))

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}
