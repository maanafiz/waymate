import type { Route } from "@/lib/route"

export interface TripPlan {
  destination: string
  /** Display string, e.g. "4:22 PM". */
  /** Display string, e.g. "3:57 PM". */
  departAt: string
  arriveAt: string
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
