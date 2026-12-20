import { rateLimit } from 'express-rate-limit'

const byUser = (req: { user?: { id: string }; ip?: string }) => req.user?.id ?? req.ip ?? 'anon'
const limited = { error: { code: 'RATE_LIMITED', message: 'Too many requests, slow down' } }

/** 100 requests a minute per user, on everything under /api. */
export const generalLimit = rateLimit({
  windowMs: 60_000,
  limit: 100,
  keyGenerator: byUser,
  message: limited,
  validate: { keyGeneratorIpFallback: false },
})

/** 20 new trips a minute per user. */
export const createTripLimit = rateLimit({
  windowMs: 60_000,
  limit: 20,
  keyGenerator: byUser,
  message: limited,
  validate: { keyGeneratorIpFallback: false },
})
