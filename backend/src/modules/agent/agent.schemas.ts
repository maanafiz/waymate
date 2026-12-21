import { z } from 'zod'

export const MAX_MESSAGE = 1000
/** The chat screen cuts longer text anyway. */
export const MAX_REPLY = 4000

export const chatRequest = z.object({
  conversationId: z.uuid(),
  message: z.string().trim().min(1).max(MAX_MESSAGE),
})

/** Matches the chat screen's reply shape (frontend/src/domain/chat.ts). Text only for now. */
export const chatReply = z.object({
  parts: z.array(z.object({ type: z.literal('text'), text: z.string().min(1).max(MAX_REPLY) })).min(1),
})

export type ChatRequest = z.infer<typeof chatRequest>
export type ChatReply = z.infer<typeof chatReply>
