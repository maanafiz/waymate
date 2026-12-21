import { Router, type RequestHandler, type Response } from 'express'
import { AppError } from '../../core/errors.js'
import { requestSignal } from '../../core/http/requestSignal.js'
import { chatReply, chatRequest } from './agent.schemas.js'
import type { AgentService } from './agent.service.js'

/** One Server-Sent Event. The first one also sends the headers. */
function sendEvent(res: Response, event: 'status' | 'delta' | 'done' | 'error', data: unknown) {
  if (!res.headersSent) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      // no-transform and X-Accel-Buffering stop proxies from holding the pieces back.
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    })
  }
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

/**
 * The reply is streamed: `status` events saying what Mate is doing and `delta` events with pieces of text,
 * then one `done` with the whole reply. A failure before the first event is an ordinary JSON error; after it,
 * an `error` event.
 */
export function createChatRouter({ agent, chatLimit }: { agent: AgentService; chatLimit: RequestHandler }) {
  const router = Router()
  router.post('/', chatLimit, async (req, res) => {
    const body = chatRequest.parse(req.body)
    try {
      const reply = await agent.chat(req.user.id, body, {
        signal: requestSignal(req, res),
        onText: (text) => sendEvent(res, 'delta', { text }),
        onStatus: (text) => sendEvent(res, 'status', { text }),
      })
      sendEvent(res, 'done', chatReply.parse(reply))
    } catch (err) {
      if (!res.headersSent) throw err
      const known = err instanceof AppError
      if (!known) req.log.error({ err }, 'Unhandled error while streaming')
      sendEvent(res, 'error', {
        code: known ? err.code : 'INTERNAL',
        message: known ? err.message : 'Something went wrong',
      })
    }
    res.end()
  })
  return router
}
