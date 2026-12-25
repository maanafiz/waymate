import { Router, type RequestHandler, type Response } from 'express'
import { AppError } from '../../core/errors.js'
import { requestSignal } from '../../core/http/requestSignal.js'
import { safeError } from '../../core/logger.js'
import type { DraftPlace } from '../../shared/tripDraft.js'
import { chatReply, chatRequest, conversationParam, type ChatError } from './agent.schemas.js'
import type { AgentService } from './agent.service.js'
import type { ChatData } from './chatData.js'

/** One Server-Sent Event. The first one also sends the headers. */
function sendEvent(res: Response, event: 'status' | 'done' | 'error', data: unknown) {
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
 * The reply is streamed: `status` events saying what Mate is doing, then one `done` with the whole reply. A failure
 * before the first event is an ordinary JSON error; after it, an `error` event, with the destination if Mate knew it.
 */
export function createChatRouter({ agent, chats, chatLimit }: { agent: AgentService; chats: Pick<ChatData, 'forgetConversation'>; chatLimit: RequestHandler }) {
  const router = Router()

  // "Start over": deletes the chat for good. Safe to repeat.
  router.delete('/:conversationId', async (req, res) => {
    const { conversationId } = conversationParam.parse(req.params)
    await chats.forgetConversation(req.user.id, conversationId)
    res.status(204).end()
  })

  router.post('/', chatLimit, async (req, res) => {
    const body = chatRequest.parse(req.body)
    let destination: DraftPlace | undefined
    try {
      const reply = await agent.chat(req.user.id, body, {
        signal: requestSignal(req, res),
        onStatus: (text) => sendEvent(res, 'status', { text }),
        onFailure: (place) => (destination = place),
      })
      sendEvent(res, 'done', chatReply.parse(reply))
    } catch (err) {
      if (!res.headersSent) throw err
      const known = err instanceof AppError
      if (!known) req.log.error(safeError(err), 'Unhandled error while streaming')
      const error: ChatError = {
        code: known ? err.code : 'INTERNAL',
        message: known ? err.message : 'Something went wrong',
        ...(destination && { destination }),
      }
      sendEvent(res, 'error', error)
    }
    res.end()
  })
  return router
}
