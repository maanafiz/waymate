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

/** Which form field the server rejected: "from", "to", "stops.1", "arriveBy", or "form" for anything else. */
export type FieldErrors = Partial<Record<string, string>>

const PLACE_REJECTED = "The route service didn't accept this place. Pick it again from the list."

/**
 * What a 400 VALIDATION_ERROR rejected, by form field, in words for the person
 * (not the server's wording). Undefined for any other error.
 */
export function fieldErrors(e: unknown): FieldErrors | undefined {
  if (!(e instanceof ApiError) || e.code !== "VALIDATION_ERROR") return undefined
  const issues = (e.details as { issues?: { field: string }[] } | undefined)?.issues
  if (!issues?.length) return undefined
  const out: FieldErrors = {}
  for (const { field } of issues) {
    const [head, index] = field.split(".")
    if (head === "from" || head === "to") out[head] = PLACE_REJECTED
    else if (head === "stops" && index !== undefined && /^\d+$/.test(index)) out[`stops.${index}`] = PLACE_REJECTED
    else if (head === "arriveBy") out.arriveBy = "Enter a time like 18:30."
    else out.form = "The route service rejected this trip. Check the details and try again."
  }
  return out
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

async function send(method: string, path: string, body: unknown, opts: RequestOptions): Promise<Response> {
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
  return res
}

async function attempt<T>(method: string, path: string, body: unknown, opts: RequestOptions): Promise<T> {
  const res = await send(method, path, body, opts)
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

/**
 * POST JSON and read the answer as Server-Sent Events, calling `onEvent` for each. A non-2xx answer
 * throws ApiError as usual, and so does a connection that drops while reading. Does not retry.
 */
export async function postEvents(
  path: string,
  body: unknown,
  onEvent: (event: string, data: unknown) => void,
  opts: RequestOptions = {},
): Promise<void> {
  const res = await send("POST", path, body, opts)
  if (!res.body) throw new ApiError(0, "The server sent no answer", "NETWORK")
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ""
  for (;;) {
    let chunk: ReadableStreamReadResult<string>
    try {
      chunk = await reader.read()
    } catch (e) {
      if (opts.signal?.aborted) throw e
      throw new ApiError(0, "Lost the connection to the server", "NETWORK")
    }
    if (chunk.done) return
    // Events end with a blank line; the last block may still be arriving.
    const blocks = (buffer + chunk.value).split("\n\n")
    buffer = blocks.pop() ?? ""
    for (const block of blocks) {
      const event = /^event: (.*)$/m.exec(block)?.[1]
      const data = /^data: (.*)$/m.exec(block)?.[1]
      if (event && data) onEvent(event, JSON.parse(data))
    }
  }
}
