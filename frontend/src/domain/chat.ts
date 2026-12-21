import type { TripRequest } from "./trip"

/** A real place Mate found. */
export interface ChatPlace {
  placeId: string
  name: string
  address: string
  lat: number
  lng: number
}

/** A place offered to choose from. `distanceM` is straight-line from the person, or null without a location. */
export interface PlaceChoice extends ChatPlace {
  distanceM: number | null
}

/** Arrival if the trip leaves when Mate answered, worked out by the server's code. */
export interface ArrivalCheck {
  /** ISO time with its offset. */
  at: string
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
  /** Places to choose from. Tapping one sends it back as the next message. */
  | { type: "place-choices"; question: string; places: PlaceChoice[]; source: string }
  /**
   * A trip Mate suggests. Places and times only: the app resolves the route
   * itself with TripService, so the model never supplies coordinates.
   */
  | {
      type: "trip-plan"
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
