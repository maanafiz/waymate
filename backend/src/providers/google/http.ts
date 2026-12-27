import type { Logger } from '../../core/logger.js'
import { UpstreamError } from '../../core/errors.js'

const TIMEOUT_MS = 5000
/** Up to 3 tries in all. This is the only place that retries a Google call. */
const RETRIES = 2

/** Which Google service a call goes to: `log` tags the server log, `label` names it in client messages. */
export type GoogleService = { log: string; label: string }
export const ROUTES_SERVICE: GoogleService = { log: 'google-routes', label: 'route service' }
export const PLACES_SERVICE: GoogleService = { log: 'google-places', label: 'place search' }

export type GoogleRequest = {
  url: string
  apiKey: string
  /** Extra headers, such as X-Goog-FieldMask. */
  headers: Record<string, string>
  body: unknown
  service: GoogleService
  log: Logger
  signal?: AbortSignal
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true })
  })

/**
 * POST JSON to Google with a 5 s timeout. Retries twice, with jitter, on a network
 * error, 429 or 5xx; never on a timeout or another 4xx. The key goes in a header and is never
 * logged. Upstream error text is logged (trimmed), never forwarded to the client.
 */
export async function postJson({ url, apiKey, headers, body, service, log, signal }: GoogleRequest): Promise<unknown> {
  const unavailable = () =>
    new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true, `The ${service.label} is not available right now`)
  let lastError: UpstreamError | undefined
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    if (attempt > 0) await sleep(200 + Math.random() * 300, signal)
    signal?.throwIfAborted()
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, ...headers },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
      })
      if (res.ok) return await res.json()

      const detail = (await res.text().catch(() => '')).slice(0, 300)
      log.warn({ upstream: service.log, status: res.status, detail, attempt }, 'Upstream rejected the request')
      if (res.status === 429 || res.status >= 500) {
        lastError = unavailable()
        continue
      }
      // 400/401/403/404: our request or key is wrong, retrying cannot help.
      throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, `The ${service.label} rejected the request`)
    } catch (err) {
      if (err instanceof UpstreamError) throw err
      if (signal?.aborted) throw err // the client went away
      if (err instanceof DOMException && err.name === 'TimeoutError') {
        log.warn({ upstream: service.log, attempt }, 'Upstream timed out')
        throw new UpstreamError(504, 'PROVIDER_TIMEOUT', true, `The ${service.label} took too long to answer`)
      }
      log.warn({ upstream: service.log, networkError: (err as Error).name, attempt }, 'Upstream network error')
      lastError = unavailable()
    }
  }
  throw lastError ?? unavailable()
}
