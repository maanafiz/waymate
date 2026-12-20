import type { Route } from "@/lib/route"

export interface TripPlan {
  destination: string
  /** When the trip leaves. The card works out the arrival from the route. */
  departAt: Date
  /** Drawn on the main map when Mate suggests it; the card itself shows no map. */
  route: Route
}

export interface ChatMessage {
  id: string
  role: "mate" | "user"
  text: string
  tripPlan?: TripPlan
}

export interface AgentReply {
  text: string
  tripPlan?: TripPlan
}

/**
 * The seam where the real AI agent plugs in later: implement this and pass it
 * to <MateChat agent={...} />. Nothing else in the chat UI needs to change.
 */
export interface ChatAgent {
  send(message: string): Promise<AgentReply>
  greeting: string
  suggestions: string[]
}
