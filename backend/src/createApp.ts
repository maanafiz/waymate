import cors from 'cors'
import express from 'express'
import { Scalar } from '@scalar/express-api-reference'
import type { Config } from './core/config.js'
import { createDatabase } from './core/db/kysely.js'
import type { Pool } from './core/db/pool.js'
import { createCurrentUser } from './core/auth/currentUser.js'
import { errorHandler, notFoundHandler } from './core/http/errorHandler.js'
import { createRateLimits } from './core/http/rateLimit.js'
import { createRequestLogger, type Logger } from './core/logger.js'
import { buildOpenApiDocument } from './docs/openapi.js'
import { createChatRouter } from './modules/agent/agent.routes.js'
import { createAgentService } from './modules/agent/agent.service.js'
import { createChatData } from './modules/agent/chatData.js'
import { createConversationStore } from './modules/agent/conversationStore.js'
import { createRunLogStore } from './modules/agent/runLog.js'
import { defaultAreaAt } from './modules/agent/searchArea.js'
import { createHealthRouter } from './modules/health/health.routes.js'
import { createPlacesRouter } from './modules/places/places.routes.js'
import { createRoutingRouter } from './modules/routing/routing.routes.js'
import { createTripDraftStore, createTripsRepository, forgetUserTrips } from './modules/trips/trips.repository.js'
import { createTripsRouter } from './modules/trips/trips.routes.js'
import { createTripsService } from './modules/trips/trips.service.js'
import { createForgetUser, createMyDataRouter } from './myData.js'
import type { Providers } from './providers/index.js'

/** Everything the app needs from outside. Production builds these in deps.ts; tests pass fakes. */
export type AppDeps = Providers & {
  config: Pick<Config, 'FRONTEND_ORIGIN'> & Partial<Pick<Config, 'DEFAULT_AREA'>>
  pool: Pool
  logger: Logger
  /** Whether "delete all my data" works. Off unless the entry point turns it on: only local development does. */
  allowDeleteAll?: boolean
}

/** The composition root: wires modules to their dependencies. Builds nothing from the environment itself. */
export function createApp({ config, pool, logger, routeProvider, placeProvider, llmProvider, allowDeleteAll = false }: AppDeps) {
  const limits = createRateLimits()
  const openApiDocument = buildOpenApiDocument()
  const db = createDatabase(pool)
  const trips = createTripsService({ repo: createTripsRepository(db), routeProvider })
  const chats = createChatData({ db, draftsOn: createTripDraftStore })
  const agent = createAgentService({ llm: llmProvider, store: createConversationStore(db), drafts: createTripDraftStore(db), log: logger, placeProvider, routeProvider, runLog: createRunLogStore(db), defaultArea: defaultAreaAt(config.DEFAULT_AREA) })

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
  app.get('/api/docs', Scalar({ url: '/api/docs/openapi.json', pageTitle: 'Waymate API' }))
  // Everything below acts as the stubbed demo user (see core/auth/currentUser.ts).
  app.use('/api', createCurrentUser(pool), limits.general)
  app.use('/api/places', createPlacesRouter({ placeProvider }))
  app.use('/api/routes', createRoutingRouter({ routeProvider, costLimit: limits.routeCost }))
  app.use('/api/trips', createTripsRouter({ trips, createLimit: limits.createTrip }))

  app.use('/api/chat', createChatRouter({ agent, chats, chatLimit: limits.chat }))
  // "Delete my data" runs each module's own delete in one transaction (myData.ts).
  app.use('/api/me', createMyDataRouter({ forgetUser: createForgetUser(db, { trips: forgetUserTrips, chats: chats.forgetUser }), allowDeleteAll }))

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}
