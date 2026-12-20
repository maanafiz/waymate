/** An error we expect and want the client to see, with a stable code. */
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export const notFound = (what = 'Trip') =>
  new AppError(404, 'NOT_FOUND', `${what} not found`)

/**
 * The route provider (or another upstream service) failed.
 * 502 = bad answer or rejected request, 503 = unavailable, 504 = timed out.
 * `retryable` tells the client whether trying again can help.
 */
export class UpstreamError extends Error {
  constructor(
    public status: 502 | 503 | 504,
    public code: 'PROVIDER_BAD_RESPONSE' | 'PROVIDER_UNAVAILABLE' | 'PROVIDER_TIMEOUT',
    public retryable: boolean,
    message = 'The route service is not available right now',
  ) {
    super(message)
    this.name = 'UpstreamError'
  }
}

/** No driving route exists between the places. Thrown by route providers, mapped to 422 by the error handler. */
export class NoRouteError extends Error {
  constructor() {
    super('No driving route found')
    this.name = 'NoRouteError'
  }
}
