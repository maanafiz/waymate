import { Router } from 'express'
import { AppError } from '../../core/errors.js'
import type { PrivacyRepository } from './privacy.repository.js'
import { conversationParam, deletedData } from './privacy.schemas.js'

/** The person's deletion controls. Both are permanent and safe to repeat. Mounted at /api. */
export function createPrivacyRouter({ privacy, allowDeleteAll }: { privacy: PrivacyRepository; allowDeleteAll: boolean }) {
  const router = Router()

  router.delete('/chat/:conversationId', async (req, res) => {
    const { conversationId } = conversationParam.parse(req.params)
    await privacy.forgetConversation(req.user.id, conversationId)
    res.status(204).end()
  })

  router.delete('/me/data', async (req, res) => {
    // Login is stubbed, so on a public server anyone could wipe the shared demo user. Off until there is real login.
    if (!allowDeleteAll) throw new AppError(403, 'DELETE_ALL_DISABLED', 'Deleting all data is switched off on this public demo')
    res.json(deletedData.parse({ deleted: await privacy.forgetUser(req.user.id) }))
  })

  return router
}
