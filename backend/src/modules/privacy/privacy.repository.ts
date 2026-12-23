import type { Database } from '../../core/db/kysely.js'

/** How many rows "delete my data" removed. */
export interface DeletedCounts {
  trips: number
  drafts: number
  chatMessages: number
  runs: number
}

/**
 * Permanent deletion of a person's data. It works across the trips and chat tables, so it has its own queries:
 * a feature never imports another. Every delete is scoped to one user and runs in one transaction, all or nothing.
 */
export interface PrivacyRepository {
  /** One chat: its messages, its trip draft and its run records. A trip started from it stays in History. */
  forgetConversation(userId: string, conversationId: string): Promise<void>
  /** Every trip (deleted ones too), draft, message and run record. The account row stays. */
  forgetUser(userId: string): Promise<DeletedCounts>
}

export function createPrivacyRepository(db: Database): PrivacyRepository {
  return {
    async forgetConversation(userId, conversationId) {
      await db.transaction().execute(async (tx) => {
        await tx.deleteFrom('chatMessages').where('userId', '=', userId).where('conversationId', '=', conversationId).execute()
        // Only a draft has a conversation id: a started trip is never matched.
        await tx.deleteFrom('trips').where('userId', '=', userId).where('conversationId', '=', conversationId).where('status', '=', 'draft').execute()
        await tx.deleteFrom('agentRuns').where('userId', '=', userId).where('conversationId', '=', conversationId).execute()
      })
    },

    async forgetUser(userId) {
      return db.transaction().execute(async (tx) => {
        // Stops go with their trip (ON DELETE CASCADE).
        const drafts = await tx.deleteFrom('trips').where('userId', '=', userId).where('status', '=', 'draft').executeTakeFirst()
        const trips = await tx.deleteFrom('trips').where('userId', '=', userId).executeTakeFirst()
        const messages = await tx.deleteFrom('chatMessages').where('userId', '=', userId).executeTakeFirst()
        const runs = await tx.deleteFrom('agentRuns').where('userId', '=', userId).executeTakeFirst()
        return {
          trips: Number(trips.numDeletedRows),
          drafts: Number(drafts.numDeletedRows),
          chatMessages: Number(messages.numDeletedRows),
          runs: Number(runs.numDeletedRows),
        }
      })
    },
  }
}
