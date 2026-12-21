import type { Database } from '../../core/db/kysely.js'
import type { LlmMessage } from '../../providers/llmProvider.js'

/** Mate's short-term memory. Every call is scoped to one user's conversation. */
export interface ConversationStore {
  /** The newest `limit` messages, oldest first. */
  recent(userId: string, conversationId: string, limit: number): Promise<LlmMessage[]>
  /** Saves the messages in order, all or none. */
  append(userId: string, conversationId: string, messages: LlmMessage[]): Promise<void>
}

export function createConversationStore(db: Database): ConversationStore {
  return {
    async recent(userId, conversationId, limit) {
      const rows = await db
        .selectFrom('chatMessages')
        .select(['role', 'content'])
        .where('userId', '=', userId)
        .where('conversationId', '=', conversationId)
        .orderBy('id', 'desc')
        .limit(limit)
        .execute()
      return rows.reverse()
    },

    async append(userId, conversationId, messages) {
      await db
        .insertInto('chatMessages')
        .values(messages.map((m) => ({ userId, conversationId, role: m.role, content: m.content })))
        .execute()
    },
  }
}
