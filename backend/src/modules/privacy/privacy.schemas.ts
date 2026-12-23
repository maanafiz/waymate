import { z } from 'zod'

export const conversationParam = z.object({ conversationId: z.uuid() })

export const deletedData = z.object({
  deleted: z.object({
    trips: z.number().int().min(0),
    drafts: z.number().int().min(0),
    chatMessages: z.number().int().min(0),
    runs: z.number().int().min(0),
  }),
})
