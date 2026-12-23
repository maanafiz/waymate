import type { ErrorRequestHandler, RequestHandler } from 'express'
import { z, ZodError } from 'zod'
import { AppError } from '../errors.js'
import { safeError } from '../logger.js'

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } })
}

/** Lists each invalid field once: "Invalid request: to.lat, stops". */
const validationMessage = (err: ZodError) => {
  const fields = [...new Set(err.issues.map((i) => i.path.join('.') || 'body'))]
  return `Invalid request: ${fields.join(', ')}`
}

/** One error shape for everything: { error: { code, message, details? } } */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // The response has already started: Express must close the connection itself.
  if (res.headersSent) return next(err)

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: validationMessage(err),
        details: {
          ...z.flattenError(err),
          issues: err.issues.map((i) => ({ field: i.path.join('.') || 'body', message: i.message })),
        },
      },
    })
    return
  }
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } })
    return
  }
  // Errors from express.json() (body-parser).
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'BAD_JSON', message: 'Body is not valid JSON' } })
    return
  }
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Body too large' } })
    return
  }
  // A bug: log where it happened and the request id, but never show internals to the client.
  req.log.error(safeError(err), 'Unhandled error')
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' } })
}
