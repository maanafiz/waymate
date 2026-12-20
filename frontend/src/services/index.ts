import { httpChatAgent } from "./http-chat-agent"
import { mockChatAgent } from "./mock-chat-agent"
import { httpTripService } from "./http-trip-service"
import { mockTripService } from "./mock-trip-service"

/**
 * The one place that decides mock or real. The agent is real when
 * VITE_USE_MOCK_AGENT=false. The trip service is real when VITE_TRIP_SERVICE=http.
 */
export const chatAgent = import.meta.env.VITE_USE_MOCK_AGENT === "false" ? httpChatAgent : mockChatAgent
export const tripService = import.meta.env.VITE_TRIP_SERVICE === "http" ? httpTripService : mockTripService

export type { ChatAgent } from "./chat-agent"
export type { TripService, TripPage, SavedTrip, StartTripInput } from "./trip-service"
