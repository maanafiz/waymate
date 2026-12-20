import type { AgentReply } from "@/domain/chat"

/**
 * The seam where the real AI agent plugs in: implement this and pass it
 * to useChat. Nothing else in the chat UI needs to change.
 */
export interface ChatAgent {
  /** Rejects on failure; abort with `signal` to cancel. */
  send(input: { conversationId: string; message: string; signal?: AbortSignal }): Promise<AgentReply>
  greeting: string
  suggestions: string[]
}
