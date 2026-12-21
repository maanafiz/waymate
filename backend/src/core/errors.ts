/**
 * The base for every error the client is allowed to see: an HTTP status, a stable code and a
 * safe message. The error handler turns any AppError into { error: { code, message, details? } }.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export const notFound = (what: string) => new AppError(404, 'NOT_FOUND', `${what} not found`)

/**
 * An upstream service (Google Routes or Places) failed.
 * 502 = bad answer or rejected request, 503 = unavailable, 504 = timed out.
 * `retryable` (also sent as details.retryable) tells the client whether trying again can help.
 */
export class UpstreamError extends AppError {
  constructor(
    status: 502 | 503 | 504,
    code: 'PROVIDER_BAD_RESPONSE' | 'PROVIDER_UNAVAILABLE' | 'PROVIDER_TIMEOUT',
    public readonly retryable: boolean,
    message = 'An upstream service is not available right now',
  ) {
    super(status, code, message, { retryable })
    this.name = 'UpstreamError'
  }
}

/** No driving route exists between the places. Thrown by route providers. */
export class NoRouteError extends AppError {
  constructor() {
    super(422, 'NO_ROUTE', 'No driving route found')
    this.name = 'NoRouteError'
  }
}
