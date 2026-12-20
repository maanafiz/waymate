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
