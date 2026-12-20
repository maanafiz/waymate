import type { Request, Response } from 'express'

/** Aborts when the client disconnects before we answer, so provider calls can stop early. */
export function requestSignal(_req: Request, res: Response): AbortSignal {
  const controller = new AbortController()
  res.on('close', () => {
    if (!res.writableFinished) controller.abort()
  })
  return controller.signal
}
