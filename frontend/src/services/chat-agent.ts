import type { AgentReply, ChatPlace, ConfirmedTimes, PlaceChoiceAnswer } from "@/domain/chat"
import type { LatLng } from "@/lib/geo"

/** A request to try. `about` picks its icon. */
export interface ChatExample {
  about: "fuel" | "time" | "trip"
  text: string
}

/**
 * The seam where the real AI agent plugs in: implement this and pass it
 * to useChat. Nothing else in the chat UI needs to change.
 */
export interface ChatAgent {
  /** Rejects on failure; abort with `signal` to cancel. */
  send(input: {
    conversationId: string
    message: string
    /** Where the person is, when there is a fix. */
    location?: LatLng
    /** Places found earlier in this conversation. */
    places?: ChatPlace[]
    /** Times the person just confirmed on the trip times card. */
    tripTimes?: ConfirmedTimes
    /** Places the person just picked on the place choices card. Each is one of `places`. */
    placeChoices?: PlaceChoiceAnswer[]
    signal?: AbortSignal
    /** Pieces of the reply as they arrive. The resolved reply is the final version. */
    onText?: (text: string) => void
    /** What Mate is doing, e.g. "Searching for places…". */
    onStatus?: (text: string) => void
  }): Promise<AgentReply>
  /** Deletes a conversation on the server for good: what was said and its planned trip. */
  forget(conversationId: string): Promise<void>
  greeting: string
  /** Shown in an empty chat; tapping one sends its text. */
  examples: ChatExample[]
}
