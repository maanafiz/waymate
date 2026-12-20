import cors from 'cors'
import express from 'express'
import { env } from './config/env.js'
import { health } from './routes/health.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true }))
  app.use(express.json({ limit: '100kb' }))
  app.use('/api/health', health)
  return app
}
