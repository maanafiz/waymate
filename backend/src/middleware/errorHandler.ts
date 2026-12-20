import type { ErrorRequestHandler, RequestHandler } from 'express'
import { z, ZodError } from 'zod'
import { AppError, UpstreamError } from '../errors.js'
import { NoRouteError } from '../providers/routeProvider.js'

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } })
}

/** One error shape for everything: { error: { code, message, details? } } */
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: `Invalid request: ${err.issues.map((i) => i.path.join('.') || 'body').filter((v, i, a) => a.indexOf(v) === i).join(', ')}`,
        details: {
          ...z.flattenError(err),
          issues: err.issues.map((i) => ({ field: i.path.join('.') || 'body', message: i.message })),
        },
      },
    })
  } else if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } })
  } else if (err instanceof UpstreamError) {
    res.status(err.status).json({
      error: { code: err.code, message: err.message, details: { retryable: err.retryable } },
    })
  } else if (err instanceof NoRouteError) {
    res.status(422).json({ error: { code: 'NO_ROUTE', message: err.message } })
  } else if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'BAD_JSON', message: 'Body is not valid JSON' } })
  } else if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Body too large' } })
  } else {
    console.error(JSON.stringify({ id: res.locals.requestId, error: err instanceof Error ? (err.message || err.name) : 'unknown', code: (err as { code?: string })?.code })) // log it, but never show internals to the client
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' } })
  }
}
