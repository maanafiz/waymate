import cors from 'cors'
import express from 'express'
import { env } from './config/env.js'
import { currentUser } from './middleware/currentUser.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { requestLog } from './middleware/requestId.js'
import { generalLimit } from './middleware/rateLimit.js'
import { health } from './routes/health.js'
import { placesRouter } from './routes/places.js'
import { routesRouter } from './routes/routePreview.js'
import { tripsRouter } from './routes/trips.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.use(requestLog)
  app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true }))
  app.use(express.json({ limit: '100kb' }))

  app.use('/api/health', health)
  // Everything below acts as the stubbed demo user (see middleware/currentUser.ts).
  app.use('/api', currentUser, generalLimit)
  app.use('/api/places', placesRouter)
  app.use('/api/routes', routesRouter)
  app.use('/api/trips', tripsRouter)

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}

// Vercel runs this file as the server entry, so it needs the app as the default export.
// Local dev still starts through src/index.ts with app.listen().
export default createApp()
