import { rateLimit } from 'express-rate-limit'

const byUser = (req: { user?: { id: string }; ip?: string }) => req.user?.id ?? req.ip ?? 'anon'
const limited = { error: { code: 'RATE_LIMITED', message: 'Too many requests, slow down' } }

const perMinute = (limit: number) =>
  rateLimit({
    windowMs: 60_000,
    limit,
    keyGenerator: byUser,
    message: limited,
    validate: { keyGeneratorIpFallback: false },
  })

/** One set of limiters per app, so each app (and each test) has its own counters. */
export function createRateLimits() {
  return {
    /** 100 requests a minute per user, on everything under /api. */
    general: perMinute(100),
    /** 20 new trips a minute per user. */
    createTrip: perMinute(20),
    /** Each route preview costs money once Google is on: 30 a minute per user, on top of the general limit. */
    routeCost: perMinute(30),
    /** Each chat message is a paid model call: 20 a minute per user. */
    chat: perMinute(20),
  }
}
export type RateLimits = ReturnType<typeof createRateLimits>
