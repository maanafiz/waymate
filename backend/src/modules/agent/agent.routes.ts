import { Router, type RequestHandler } from 'express'
import { requestSignal } from '../../core/http/requestSignal.js'
import { chatReply, chatRequest } from './agent.schemas.js'
import type { AgentService } from './agent.service.js'

export function createChatRouter({ agent, chatLimit }: { agent: AgentService; chatLimit: RequestHandler }) {
  const router = Router()
  router.post('/', chatLimit, async (req, res) => {
    const reply = await agent.chat(req.user.id, chatRequest.parse(req.body), requestSignal(req, res))
    res.json(chatReply.parse(reply))
  })
  return router
}
