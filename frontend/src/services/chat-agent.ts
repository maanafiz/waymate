import type { AgentReply } from "@/domain/chat"

/**
 * The seam where the real AI agent plugs in: implement this and pass it
 * to useChat. Nothing else in the chat UI needs to change.
 */
export interface ChatAgent {
  /** Rejects on failure; abort with `signal` to cancel. */
  send(input: {
    conversationId: string
    message: string
    signal?: AbortSignal
    /** Pieces of the reply as they arrive. The resolved reply is the final version. */
    onText?: (text: string) => void
  }): Promise<AgentReply>
  greeting: string
  suggestions: string[]
}
