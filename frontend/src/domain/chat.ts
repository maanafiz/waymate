import type { TripRequest } from "./trip"

/** A real place Mate found. */
export interface ChatPlace {
  placeId: string
  name: string
  address: string
  lat: number
  lng: number
}

/** A place offered to choose from. `distanceM` is straight-line from the trip's start, or from the person when it has none. Null when neither is known. */
export interface PlaceChoice extends ChatPlace {
  distanceM: number | null
}

/** Which part of the trip a place is for. */
export type PlaceSlot = "start" | "destination" | "stop"

/** One row on the place choices card. With places the person taps one; without, they type the answer. Mate asks in words. */
export interface PlaceQuestion {
  slot: PlaceSlot | "time"
  /** What it is about, such as "Gas station" or "Time". */
  label: string
  places: PlaceChoice[]
}

/** A place the person picked on the card, sent with the next message. */
export interface PlaceChoiceAnswer {
  slot: PlaceSlot
  place: ChatPlace
}

/** The trip's times, worked out by the server's code from the route, the stop times and the person's clock. */
export interface ArrivalCheck {
  /** When the trip arrives, leaving at the planned time. An ISO time. */
  at: string
  /** With an arrive-by time: the latest the trip can leave. */
  leaveBy?: string
  /** Minutes spent stopped, already part of `at`. */
  stopMinutes: number
  /** With an "arrive by" time, one of these two. */
  spareMinutes?: number
  lateMinutes?: number
}

/**
 * One piece of a chat message. The agent returns a list of parts; the chat
 * renders each by type. Add a new suggestion type here and in `MateChat`.
 */
export type MessagePart =
  | { type: "text"; text: string }
  /** Up to nine choices, shown one at a time on one card. The picks go with the next message. */
  | { type: "place-choices"; questions: PlaceQuestion[]; source: string }
  /**
   * A trip Mate suggests. Places and times only: the app resolves the route
   * itself with TripService, so the model never supplies coordinates.
   */
  | {
      type: "trip-plan"
      /** The trip Mate planned, kept on the server: Start turns it into the started trip. */
      tripId?: string
      request: TripRequest
      /** ISO time the trip leaves. */
      departAt?: string
      arrival?: ArrivalCheck
    }

export interface ChatMessage {
  id: string
  role: "mate" | "user"
  parts: MessagePart[]
}

export interface AgentReply {
  parts: MessagePart[]
  /** Places found so far, to send back with the next message. */
  places?: ChatPlace[]
}
