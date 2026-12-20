import { postJson } from "@/api/client"
import type { AgentReply } from "@/domain/chat"
import type { ChatAgent } from "./chat-agent"

/**
 * The real agent: one POST to the backend, which runs the model and its tools.
 * The reply is untrusted; `useChat` validates it with `parseMessageParts`.
 */
export const httpChatAgent: ChatAgent = {
  greeting: "Where are we going today?",
  suggestions: [
    "Take me to the Avalon Mall, stop for fuel, find a quiet coffee shop with accessible parking, and make sure I arrive before 4:30 pm.",
  ],
  send({ conversationId, message, signal }) {
    return postJson<AgentReply>("/api/chat", { conversationId, message }, { signal })
  },
}
