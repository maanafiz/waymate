import { Router } from 'express'
import type { PrivacyRepository } from './privacy.repository.js'
import { conversationParam, deletedData } from './privacy.schemas.js'

/** The person's deletion controls. Both are permanent and safe to repeat. Mounted at /api. */
export function createPrivacyRouter({ privacy }: { privacy: PrivacyRepository }) {
  const router = Router()

  router.delete('/chat/:conversationId', async (req, res) => {
    const { conversationId } = conversationParam.parse(req.params)
    await privacy.forgetConversation(req.user.id, conversationId)
    res.status(204).end()
  })

  router.delete('/me/data', async (req, res) => {
    res.json(deletedData.parse({ deleted: await privacy.forgetUser(req.user.id) }))
  })

  return router
}
