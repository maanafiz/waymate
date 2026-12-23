import type { Database, Executor } from '../../core/db/kysely.js'
import type { TripDraftStore } from '../../shared/tripDraft.js'

/** How many chat rows "delete my data" removed. */
export interface DeletedChats {
  chatMessages: number
  runs: number
}

/** The agent's own data: chat messages, run records and, through the draft port, each conversation's draft. */
export interface ChatData {
  /** "Start over": one chat's messages, draft and run records, in one transaction. A trip started from it stays in History. */
  forgetConversation(userId: string, conversationId: string): Promise<void>
  /** Every message and run record of one person, on the caller's executor so "delete my data" can join it to other deletes. */
  forgetUser(db: Executor, userId: string): Promise<DeletedChats>
}

/** `draftsOn` builds the draft store on a given executor, so the draft goes in the same transaction as the chat. */
export function createChatData({ db, draftsOn }: { db: Database; draftsOn: (db: Executor) => TripDraftStore }): ChatData {
  return {
    async forgetConversation(userId, conversationId) {
      await db.transaction().execute(async (tx) => {
        await tx.deleteFrom('chatMessages').where('userId', '=', userId).where('conversationId', '=', conversationId).execute()
        await draftsOn(tx).remove(userId, conversationId)
        await tx.deleteFrom('agentRuns').where('userId', '=', userId).where('conversationId', '=', conversationId).execute()
      })
    },

    async forgetUser(tx, userId) {
      const messages = await tx.deleteFrom('chatMessages').where('userId', '=', userId).executeTakeFirst()
      const runs = await tx.deleteFrom('agentRuns').where('userId', '=', userId).executeTakeFirst()
      return { chatMessages: Number(messages.numDeletedRows), runs: Number(runs.numDeletedRows) }
    },
  }
}
