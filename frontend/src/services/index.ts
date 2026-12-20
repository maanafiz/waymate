import { httpChatAgent } from "./http-chat-agent"
import { mockChatAgent } from "./mock-chat-agent"
import { mockTripService } from "./mock-trip-service"

/**
 * The one place that decides mock or real. The agent is real when
 * VITE_USE_MOCK_AGENT=false; the trip service stays mock until the backend has trips.
 */
export const chatAgent = import.meta.env.VITE_USE_MOCK_AGENT === "false" ? httpChatAgent : mockChatAgent
export const tripService = mockTripService

export type { ChatAgent } from "./chat-agent"
export type { TripService, TripPage } from "./trip-service"
