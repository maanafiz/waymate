import type { TripRequest } from "./trip"

/**
 * One piece of a chat message. The agent returns a list of parts; the chat
 * renders each by type. Add a new suggestion type here and in `MateChat`.
 */
export type MessagePart =
  | { type: "text"; text: string }
  /**
   * A trip Mate suggests. Places and times only: the app resolves the route
   * itself with TripService, so the model never supplies coordinates.
   */
  | { type: "trip-plan"; request: TripRequest; /** ISO time the trip leaves. */ departAt?: string }

export interface ChatMessage {
  id: string
  role: "mate" | "user"
  parts: MessagePart[]
}

export interface AgentReply {
  parts: MessagePart[]
}
