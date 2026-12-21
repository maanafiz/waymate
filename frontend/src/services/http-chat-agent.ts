import { ApiError, postEvents } from "@/api/client"
import type { AgentReply } from "@/domain/chat"
import type { ChatAgent } from "./chat-agent"

/**
 * The real agent: one POST to the backend, which streams the model's answer back.
 * Everything it sends is untrusted; `useChat` validates the reply with `parseMessageParts`.
 */
export const httpChatAgent: ChatAgent = {
  greeting: "Where are we going today?",
  suggestions: [
    "Take me to the Avalon Mall, stop for fuel, find a quiet coffee shop with accessible parking, and make sure I arrive before 4:30 pm.",
  ],
  async send({ conversationId, message, signal, onText }) {
    let reply: AgentReply | undefined
    await postEvents(
      "/api/chat",
      { conversationId, message },
      (event, data) => {
        if (event === "delta") {
          const { text } = data as { text?: unknown }
          if (typeof text === "string") onText?.(text)
        } else if (event === "done") {
          reply = data as AgentReply
        } else if (event === "error") {
          const error = data as { code?: string; message?: string }
          throw new ApiError(0, error.message ?? "Mate couldn't answer", error.code)
        }
      },
      { signal },
    )
    if (!reply) throw new ApiError(0, "The answer was cut off", "NETWORK")
    return reply
  },
}
