import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { pino, type Logger } from 'pino'
import { pinoHttp } from 'pino-http'

export type { Logger }

/**
 * What never reaches the logs, as a second line of defence (the request serializer below
 * already logs only method and path): auth and cookie headers, the Google key header,
 * and a `key` query parameter. Request and response bodies are never logged, because they
 * carry places and positions (personal data).
 */
const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-goog-api-key"]',
  'res.headers["set-cookie"]',
  'headers.authorization',
  'headers["x-goog-api-key"]',
]

export type LoggerOptions = { level?: string; pretty?: boolean }

/**
 * The one application logger: JSON lines on stdout (what Vercel collects). `pretty` is for local
 * dev only and needs the pino-pretty dev dependency, so it stays off unless LOG_PRETTY=true.
 */
export function createLogger({ level = 'info', pretty = false }: LoggerOptions = {}): Logger {
  return pino({
    level,
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    ...(pretty && { transport: { target: 'pino-pretty', options: { singleLine: true } } }),
  })
}

/** Path with any `key` query parameter masked. Other query values (cursors, flags) are kept. */
const safeUrl = (url = '') => url.replace(/([?&]key=)[^&]*/gi, '$1[redacted]')

/** An incoming X-Request-Id is trusted only if it is short and plain; otherwise we make our own. */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/

/**
 * Request logging middleware: one line per request with reqId, method, route, status and ms.
 * Sets X-Request-Id on every response, and gives each request `req.log`, a child logger that
 * carries the request id, for errors logged while handling it.
 */
export function createRequestLogger(logger: Logger) {
  return pinoHttp({
    logger,
    quietReqLogger: true,
    genReqId(req: IncomingMessage, res: ServerResponse) {
      const incoming = req.headers['x-request-id']
      const id = typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID()
      res.setHeader('X-Request-Id', id)
      return id
    },
    customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    customSuccessObject: (req, res, val) => summary(req, res, val),
    customErrorObject: (req, res, _err, val) => summary(req, res, val),
    serializers: {
      // Only the path and query (key masked): method, route and status are already on the line.
      req: (req: { url?: string }) => ({ url: safeUrl(req.url) }),
      res: (res: { statusCode?: number }) => ({ status: res.statusCode }),
    },
  })
}

type ExpressishReq = IncomingMessage & { originalUrl?: string; route?: { path?: unknown } }

/**
 * The matched route pattern (/api/trips/:id), not the raw URL, so ids and query strings stay out.
 * Express resets req.baseUrl once an error leaves a router, so the mount path is rebuilt from the
 * original URL: drop as many trailing segments as the pattern has. Unmatched requests (404s) log
 * their path.
 */
export function routeOf(req: IncomingMessage): string {
  const r = req as ExpressishReq
  const path = (r.originalUrl ?? r.url ?? '').split('?')[0] || '/'
  const pattern = r.route?.path
  if (typeof pattern !== 'string') return path
  const segments = path.split('/').filter(Boolean)
  const patternLength = pattern.split('/').filter(Boolean).length
  const base = segments.slice(0, segments.length - patternLength).join('/')
  return `/${base}${pattern === '/' ? '' : pattern}`.replace(/^\/\//, '/')
}

function summary(req: IncomingMessage, res: ServerResponse, val: { responseTime?: number }) {
  return { method: req.method, route: routeOf(req), status: res.statusCode, ms: Math.round(val.responseTime ?? 0) }
}
