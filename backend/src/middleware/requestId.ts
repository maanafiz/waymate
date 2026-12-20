import { randomUUID } from 'node:crypto'
import type { RequestHandler } from 'express'

/** Gives every request an id (X-Request-Id) and logs one JSON line when it ends. Never logs bodies or keys. */
export const requestLog: RequestHandler = (req, res, next) => {
  const id = randomUUID()
  const started = performance.now()
  res.locals.requestId = id
  res.setHeader('X-Request-Id', id)
  res.on('finish', () => {
    console.log(
      JSON.stringify({
        id,
        method: req.method,
        route: `${req.baseUrl}${req.route?.path ?? ''}` || req.path,
        status: res.statusCode,
        ms: Math.round(performance.now() - started),
      }),
    )
  })
  next()
}
