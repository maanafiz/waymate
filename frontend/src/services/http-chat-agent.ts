import { ApiError, postEvents, requestJson } from "@/api/client"
import type { AgentReply } from "@/domain/chat"
import { localIso } from "@/lib/format"
import type { ChatAgent } from "./chat-agent"

/**
 * The real agent: one POST to the backend, which streams the model's answer back.
 * Everything it sends is untrusted; `useChat` validates the reply with `parseMessageParts`.
 */
export const httpChatAgent: ChatAgent = {
  greeting: "Where are we going today?",
  examples: [
    { about: "fuel", text: "Take me to the nearest gas station" },
    { about: "time", text: "Get me to the airport in 45 minutes" },
    {
      about: "trip",
      text: "Take me to the Avalon Mall, stop for fuel, find a quiet coffee shop with accessible parking, and make sure I arrive before 4:30 pm.",
    },
  ],
  async send({ conversationId, message, location, places, tripTimes, placeChoices, signal, onText, onStatus }) {
    let reply: AgentReply | undefined
    await postEvents(
      "/api/chat",
      {
        conversationId,
        message,
        now: localIso(new Date()),
        ...(location && { location: { lat: location.lat, lng: location.lng } }),
        ...(places && places.length > 0 && { places }),
        ...(tripTimes && { tripTimes }),
        ...(placeChoices && placeChoices.length > 0 && { placeChoices }),
      },
      (event, data) => {
        if (event === "delta" || event === "status") {
          const { text } = data as { text?: unknown }
          if (typeof text === "string") (event === "delta" ? onText : onStatus)?.(text)
        } else if (event === "done") {
          reply = data as AgentReply
        } else if (event === "error") {
          const error = data as { code?: string; message?: string; destination?: unknown }
          throw new ApiError(0, error.message ?? "Mate couldn't answer", error.code, { destination: error.destination })
        }
      },
      { signal },
    )
    if (!reply) throw new ApiError(0, "The answer was cut off", "NETWORK")
    return reply
  },
  async forget(conversationId) {
    // Safe to repeat: deleting what is already gone is not an error.
    await requestJson("DELETE", `/api/chat/${conversationId}`, undefined, { retry: true, timeoutMs: 15_000 })
  },
}
