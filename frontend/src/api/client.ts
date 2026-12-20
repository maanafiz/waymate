/** A failed API call: the server answered with an error status. */
export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

/** Empty means same origin; in dev Vite proxies /api to the backend. */
const BASE_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "")

interface RequestOptions {
  signal?: AbortSignal
  /** Give up after this long. Default 60 s (an agent turn can call several tools). */
  timeoutMs?: number
}

/**
 * POST JSON and return the parsed JSON body. Throws ApiError on a non-2xx
 * status. Does not retry: a POST may not be safe to repeat, and retries of
 * model and tool calls belong on the server.
 */
export async function postJson<T>(path: string, body: unknown, opts: RequestOptions = {}): Promise<T> {
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? 60_000)
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok) throw new ApiError(res.status, `Request failed with status ${res.status}`)
  return (await res.json()) as T
}
