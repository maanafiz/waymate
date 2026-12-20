import { httpChatAgent } from "./http-chat-agent"
import { mockChatAgent } from "./mock-chat-agent"
import { httpTripService } from "./http-trip-service"

/**
 * The one place that decides mock or real. The agent is real when
 * VITE_USE_MOCK_AGENT=false. Trips and routes always use the real backend.
 */
export const chatAgent = import.meta.env.VITE_USE_MOCK_AGENT === "false" ? httpChatAgent : mockChatAgent
export const tripService = httpTripService

export type { ChatAgent } from "./chat-agent"
export type { TripService, TripPage, SavedTrip, StartTripInput } from "./trip-service"
