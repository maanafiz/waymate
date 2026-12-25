import { Router } from 'express'
import { z } from 'zod'
import type { Database, Executor } from './core/db/kysely.js'
import { AppError } from './core/errors.js'

export const deletedData = z.object({
  deleted: z.object({
    trips: z.number().int().min(0),
    drafts: z.number().int().min(0),
    chatMessages: z.number().int().min(0),
    runs: z.number().int().min(0),
  }),
})
export type DeletedCounts = z.infer<typeof deletedData>['deleted']

/** The modules' own deletes, each run on the transaction it is given. */
export interface ForgetUserParts {
  trips: (db: Executor, userId: string) => Promise<{ trips: number; drafts: number }>
  chats: (db: Executor, userId: string) => Promise<{ chatMessages: number; runs: number }>
}

/**
 * "Delete my data" as one unit of work: each module deletes its own rows, all in one transaction, so a failure keeps everything.
 * It lives at the composition root, not in a feature, because features never import each other.
 */
export function createForgetUser(db: Database, parts: ForgetUserParts) {
  return (userId: string): Promise<DeletedCounts> =>
    db.transaction().execute(async (tx) => ({ ...(await parts.trips(tx, userId)), ...(await parts.chats(tx, userId)) }))
}

/** DELETE /api/me/data. Permanent and safe to repeat. Mounted at /api/me. */
export function createMyDataRouter({ forgetUser, allowDeleteAll }: { forgetUser: (userId: string) => Promise<DeletedCounts>; allowDeleteAll: boolean }) {
  const router = Router()
  router.delete('/data', async (req, res) => {
    // Login is stubbed, so on a public server anyone could wipe the shared demo user. Off until there is real login.
    if (!allowDeleteAll) throw new AppError(403, 'DELETE_ALL_DISABLED', 'Deleting all data is switched off on this public demo')
    res.json(deletedData.parse({ deleted: await forgetUser(req.user.id) }))
  })
  return router
}
