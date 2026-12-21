import { httpChatAgent } from "./http-chat-agent"
import { httpTripService } from "./http-trip-service"

/** The one place that wires the app to the backend. */
export const chatAgent = httpChatAgent
export const tripService = httpTripService

export type { ChatAgent } from "./chat-agent"
export type { TripService, TripPage, SavedTrip, StartTripInput } from "./trip-service"
