/**
 * A failed API call. `status` is 0 when no answer came back (offline, timeout).
 * `code` and `details` come from the backend's { error: { code, message, details } }.
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown
  constructor(status: number, message: string, code = "HTTP_ERROR", details?: unknown) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.code = code
    this.details = details
  }

  /** The same call may succeed later: no answer, 429, or a server/provider failure (5xx). */
  get retryable() {
    return this.status === 0 || this.status === 429 || this.status >= 500
  }
}

/**
 * The fields a 400 VALIDATION_ERROR complained about, as one readable line
 * ("to: Required"), or undefined for any other error.
 */
export function validationMessage(e: unknown): string | undefined {
  if (!(e instanceof ApiError) || e.code !== "VALIDATION_ERROR") return undefined
  const fields = (e.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors
  if (!fields) return undefined
  const lines = Object.entries(fields).map(([field, msgs]) => `${field}: ${msgs.join(", ")}`)
  return lines.length > 0 ? lines.join("; ") : undefined
}

/** Empty means same origin; in dev Vite proxies /api to the backend. */
const BASE_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "")

const MAX_RETRIES = 2
const BACKOFF_MS = 400

export interface RequestOptions {
  signal?: AbortSignal
  /** Give up on one attempt after this long. Default 60 s (an agent turn can call several tools). */
  timeoutMs?: number
  /**
   * Repeat the call (max 2 more times, with backoff) after a network error,
   * 429 or 5xx. Only set it when sending the same request twice is safe.
   */
  retry?: boolean
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener("abort", () => {
      clearTimeout(t)
      reject(signal.reason)
    })
  })

async function attempt<T>(method: string, path: string, body: unknown, opts: RequestOptions): Promise<T> {
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? 60_000)
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout
  let res: Response
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (e) {
    if (opts.signal?.aborted) throw e // the caller gave up: not an API failure
    throw new ApiError(0, "Couldn't reach the server", "NETWORK")
  }
  if (!res.ok) {
    const err = ((await res.json().catch(() => null)) as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error
    throw new ApiError(res.status, err?.message ?? `Request failed with status ${res.status}`, err?.code, err?.details)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/**
 * Send JSON and return the parsed JSON body (undefined for 204). Throws
 * ApiError on a non-2xx status or when no answer comes back. Calls are not
 * repeated unless `opts.retry` says repeating is safe.
 */
export async function requestJson<T>(method: string, path: string, body?: unknown, opts: RequestOptions = {}): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await attempt<T>(method, path, body, opts)
    } catch (e) {
      if (!opts.retry || n >= MAX_RETRIES || !(e instanceof ApiError) || !e.retryable) throw e
      await sleep(BACKOFF_MS * 2 ** n * (0.5 + Math.random()), opts.signal)
    }
  }
}

/** POST JSON. Does not retry: a POST may not be safe to repeat, and retries of model and tool calls belong on the server. */
export function postJson<T>(path: string, body: unknown, opts: RequestOptions = {}): Promise<T> {
  return requestJson<T>("POST", path, body, opts)
}
