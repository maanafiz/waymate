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

/** Which part of the trip a place question is about. */
export type PlaceSlot = "start" | "destination" | "stop"

/** What a typed question asks for: a place for that slot, or a time. */
export type TypedAnswer = PlaceSlot | "time"

/** One question on the place choices card. An older reply has no slot: its pick goes back as plain words. */
export interface PlaceQuestion {
  id: string
  slot?: PlaceSlot
  /** Which stop, counted from 0, when the slot is a stop. */
  stopIndex?: number
  /** Set when the person types the answer; the question then has no places. A time question has no slot. */
  about?: TypedAnswer
  question: string
  places: PlaceChoice[]
}

/** A place the person picked on the card, sent with the next message. */
export interface PlaceChoiceAnswer {
  slot: PlaceSlot
  stopIndex?: number
  placeId: string
}

/** The trip's times, worked out by the server's code from the route, the stop times and the person's clock. */
export interface ArrivalCheck {
  /** When the trip arrives, leaving at the planned time. ISO time with its offset. */
  at: string
  /** The planned departure, when it is not now. */
  leaveAt?: string
  /** With an arrive-by time: the latest the trip can leave. */
  leaveBy?: string
  /** Minutes spent stopped, already part of `at`. */
  stopMinutes: number
  /** With an "arrive by" time, one of these two. */
  spareMinutes?: number
  lateMinutes?: number
}

/** When a trip runs: leaving now or at "HH:mm", or arriving by "HH:mm". */
export type TimeAnchor = { type: "leave"; at: "now" | string } | { type: "arriveBy"; time: string }

/** The times the person set on the trip times card, sent with the next message. */
export interface ConfirmedTimes {
  stops: { placeId: string; minutes: number }[]
  anchor: TimeAnchor
}

/** A stop on the trip times card, with what is known or an estimate. */
export interface TimesStop {
  placeId: string
  name: string
  minutes: number
}

/**
 * One piece of a chat message. The agent returns a list of parts; the chat
 * renders each by type. Add a new suggestion type here and in `MateChat`.
 */
export type MessagePart =
  | { type: "text"; text: string }
  /** Up to nine questions about places, asked one at a time on one card. The picks go with the next message. */
  | { type: "place-choices"; questions: PlaceQuestion[]; source: string }
  /** The times a trip still needs. A null time is for the person to choose. Confirming sends them with the next message. */
  | {
      type: "trip-times"
      stops: TimesStop[]
      anchor: { type: "leave"; at: "now" | string | null } | { type: "arriveBy"; time: string | null }
    }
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
