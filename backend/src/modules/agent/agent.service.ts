import { AppError } from '../../core/errors.js'
import type { Logger } from '../../core/logger.js'
import type { LlmMessage, LlmProvider } from '../../providers/llmProvider.js'
import { PROMPT_VERSION, SYSTEM_PROMPT } from './agent.prompts.js'
import { MAX_REPLY, type ChatReply, type ChatRequest } from './agent.schemas.js'
import type { ConversationStore } from './conversationStore.js'

/** How many earlier messages the model sees. */
export const HISTORY_LIMIT = 10

export function createAgentService({ llm, store, log }: { llm: LlmProvider | null; store: ConversationStore; log: Logger }) {
  return {
    async chat(
      userId: string,
      { conversationId, message }: ChatRequest,
      { signal, onText }: { signal?: AbortSignal; onText?: (text: string) => void } = {},
    ): Promise<ChatReply> {
      if (!llm) throw new AppError(503, 'CHAT_UNAVAILABLE', 'Chat is not set up on this server')

      const history = await store.recent(userId, conversationId, HISTORY_LIMIT)
      const question: LlmMessage = { role: 'user', content: message }
      // The client never gets more than the saved reply holds.
      let room = MAX_REPLY
      const forward = (piece: string) => {
        const part = piece.slice(0, room)
        room -= part.length
        if (part) onText?.(part)
      }
      const reply = await llm.reply({ instructions: SYSTEM_PROMPT, messages: [...history, question] }, { signal, onText: forward })
      const text = reply.text.slice(0, MAX_REPLY)
      // Saved only once there is an answer, so sending a failed message again does not duplicate it.
      await store.append(userId, conversationId, [question, { role: 'assistant', content: text }])

      // Counts only, never what was said.
      const { inputTokens, outputTokens } = reply
      log.info({ model: llm.model, promptVersion: PROMPT_VERSION, inputTokens, outputTokens }, 'Chat turn')
      return { parts: [{ type: 'text', text }] }
    },
  }
}

export type AgentService = ReturnType<typeof createAgentService>
