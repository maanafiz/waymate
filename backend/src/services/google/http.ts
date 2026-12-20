import { UpstreamError } from '../../errors.js'

const TIMEOUT_MS = 5000
const RETRIES = 1

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true })
  })

/**
 * POST JSON to Google with a 5 s timeout. Retries once, with jitter, on a network
 * error, 429 or 5xx; never on other 4xx. The key goes in a header and is never
 * logged. Upstream error text is logged (trimmed), never forwarded to the client.
 */
export async function postJson(
  url: string,
  apiKey: string,
  headers: Record<string, string>,
  body: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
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
      console.error(JSON.stringify({ upstream: 'google-routes', status: res.status, detail }))
      if (res.status === 429 || res.status >= 500) {
        lastError = new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true)
        continue
      }
      // 400/401/403/404: our request or key is wrong, retrying cannot help.
      throw new UpstreamError(502, 'PROVIDER_BAD_RESPONSE', false, 'The route service rejected the request')
    } catch (err) {
      if (err instanceof UpstreamError) throw err
      if (signal?.aborted) throw err // the client went away
      if (err instanceof DOMException && err.name === 'TimeoutError') {
        throw new UpstreamError(504, 'PROVIDER_TIMEOUT', true, 'The route service took too long to answer')
      }
      console.error(JSON.stringify({ upstream: 'google-routes', networkError: (err as Error).name }))
      lastError = new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true)
    }
  }
  throw lastError ?? new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true)
}
