export interface TripStop {
  name: string
  /** Minutes from the previous point. Omitted for the final destination. */
  minutes?: number
}

export interface TripPlan {
  destination: string
  /** Display string, e.g. "4:22 PM". */
  arriveAt: string
  stops: TripStop[]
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
