import type { ArrivalCheck, ChatPlace, MessagePart, PlaceChoice, PlaceQuestion, PlaceSlot, TimesStop, TypedAnswer } from "@/domain/chat"
import type { RoutePoint } from "@/domain/route"
import { MAX_STOP_MINUTES, type StopPoint, type TripRequest } from "@/domain/trip"

/** A trip id from the server. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const MAX_TEXT = 4000
const MAX_PLACE = 200
const MAX_STOPS = 10
// The server's own limits: a place outside them would be refused when sent back.
const MAX_PLACE_ID = 500
const MAX_ADDRESS = 500
const MAX_CHOICES = 5
const MAX_QUESTIONS = 9
const MAX_QUESTION_ID = 20
const MAX_STOP_INDEX = 7
const MAX_KNOWN_PLACES = 10
const MAX_SOURCE = 50
/** Far longer than any trip; anything above is not a real number of minutes. */
const MAX_MINUTES = 100_000

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)

const inRange = (v: unknown, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max

/** A place needs a label and real coordinates; extra fields are dropped. */
function parsePlace(v: unknown): RoutePoint | null {
  if (!isRecord(v)) return null
  const { label, lat, lng } = v
  if (typeof label !== "string" || label.trim().length === 0 || label.length > MAX_PLACE) return null
  if (!inRange(lat, 90) || !inRange(lng, 180)) return null
  return { label, lat, lng }
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const isClock = (v: unknown): v is string => typeof v === "string" && HHMM.test(v)
const isTime = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v))
/** A stop time the server and the form accept. */
const isStopMinutes = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_STOP_MINUTES

const isMinutes = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_MINUTES

/** A place the server found, or null if any field is missing or out of bounds. */
export function parseChatPlace(v: unknown): ChatPlace | null {
  if (!isRecord(v)) return null
  const { placeId, name, address, lat, lng } = v
  if (typeof placeId !== "string" || placeId.length === 0 || placeId.length > MAX_PLACE_ID) return null
  if (typeof name !== "string" || name.trim().length === 0 || name.length > MAX_PLACE) return null
  if (typeof address !== "string" || address.length > MAX_ADDRESS) return null
  if (!inRange(lat, 90) || !inRange(lng, 180)) return null
  return { placeId, name, address, lat, lng }
}

/** The places to send back with the next message: the readable ones, at most as many as the server takes. */
export function parseChatPlaces(v: unknown): ChatPlace[] {
  return Array.isArray(v) ? v.flatMap((p) => parseChatPlace(p) ?? []).slice(0, MAX_KNOWN_PLACES) : []
}

const SLOTS: readonly PlaceSlot[] = ["start", "destination", "stop"]
const TYPED: readonly TypedAnswer[] = [...SLOTS, "time"]

function parseQuestion(v: unknown): PlaceQuestion | null {
  if (!isRecord(v)) return null
  const { id, slot, stopIndex, question } = v
  // A typed question has no places; any other needs at least one.
  const about = TYPED.includes(v.about as TypedAnswer) ? (v.about as TypedAnswer) : undefined
  const places = about ? [] : Array.isArray(v.places) ? v.places.flatMap((p) => parseChoice(p) ?? []).slice(0, MAX_CHOICES) : []
  if (typeof id !== "string" || !id || typeof question !== "string" || !question.trim() || (!about && places.length === 0)) return null
  if (slot !== undefined && !SLOTS.includes(slot as PlaceSlot)) return null
  const index = slot === "stop" && Number.isInteger(stopIndex) && (stopIndex as number) >= 0 && (stopIndex as number) <= MAX_STOP_INDEX ? (stopIndex as number) : undefined
  return {
    id: id.slice(0, MAX_QUESTION_ID),
    ...(slot !== undefined && { slot: slot as PlaceSlot }),
    ...(index !== undefined && { stopIndex: index }),
    ...(about && { about }),
    question: question.slice(0, MAX_TEXT),
    places,
  }
}

function parseChoice(v: unknown): PlaceChoice | null {
  const place = parseChatPlace(v)
  if (!place || !isRecord(v)) return null
  const { distanceM } = v
  return { ...place, distanceM: typeof distanceM === "number" && Number.isFinite(distanceM) && distanceM >= 0 ? distanceM : null }
}

/** The arrival check is extra: one that can't be read is left out and the plan still shows. */
function parseArrival(v: unknown): ArrivalCheck | null {
  if (!isRecord(v)) return null
  const { at, leaveAt, leaveBy, stopMinutes, spareMinutes, lateMinutes } = v
  if (!isTime(at) || !isMinutes(stopMinutes)) return null
  return {
    at,
    ...(isTime(leaveAt) && { leaveAt }),
    ...(isTime(leaveBy) && { leaveBy }),
    stopMinutes,
    ...(isMinutes(spareMinutes) && { spareMinutes }),
    ...(isMinutes(lateMinutes) && { lateMinutes }),
  }
}

function parseRequest(v: unknown): TripRequest | null {
  if (!isRecord(v)) return null
  const { from, to, stops, arriveBy } = v
  const start = parsePlace(from)
  const end = parsePlace(to)
  if (!start || !end) return null
  if (!Array.isArray(stops) || stops.length > MAX_STOPS) return null
  // A stop keeps how long the person stays there, when the server sent a time it accepts.
  const stopPoints = stops.map((s): StopPoint | null => {
    const point = parsePlace(s)
    const minutes = isRecord(s) ? s.minutes : undefined
    return point && (isStopMinutes(minutes) ? { ...point, minutes } : point)
  })
  if (!stopPoints.every((p): p is StopPoint => p !== null)) return null
  if (arriveBy !== undefined && !isClock(arriveBy)) return null
  // Only the start can be the device's position.
  const gps = isRecord(from) && from.gps === true
  return {
    from: gps ? { ...start, gps } : start,
    to: end,
    stops: stopPoints,
    ...(arriveBy !== undefined && { arriveBy }),
  }
}

function parseTimesStop(v: unknown): TimesStop | null {
  if (!isRecord(v)) return null
  const { placeId, name, minutes } = v
  if (typeof placeId !== "string" || placeId.length === 0 || placeId.length > MAX_PLACE_ID) return null
  if (typeof name !== "string" || name.trim().length === 0 || name.length > MAX_PLACE) return null
  return isStopMinutes(minutes) ? { placeId, name, minutes } : null
}

/** The trip times card: every stop readable and a time anchor it understands, or nothing. */
function parseTripTimes(v: Record<string, unknown>): MessagePart | null {
  const { stops, anchor } = v
  if (!Array.isArray(stops) || stops.length > MAX_STOPS || !isRecord(anchor)) return null
  const parsed = stops.map(parseTimesStop)
  if (!parsed.every((s): s is TimesStop => s !== null)) return null
  if (anchor.type === "leave" && (anchor.at === null || anchor.at === "now" || isClock(anchor.at))) {
    return { type: "trip-times", stops: parsed, anchor: { type: "leave", at: anchor.at } }
  }
  if (anchor.type === "arriveBy" && (anchor.time === null || isClock(anchor.time))) {
    return { type: "trip-times", stops: parsed, anchor: { type: "arriveBy", time: anchor.time } }
  }
  return null
}

function parsePart(v: unknown): MessagePart | null {
  if (!isRecord(v)) return null
  if (v.type === "text") {
    return typeof v.text === "string" && v.text.trim() ? { type: "text", text: v.text.slice(0, MAX_TEXT) } : null
  }
  if (v.type === "place-choices") {
    // An older reply holds one question with no slot.
    const raw = Array.isArray(v.questions) ? v.questions : [{ id: "place", question: v.question, places: v.places }]
    const questions = raw.slice(0, MAX_QUESTIONS).flatMap((q) => parseQuestion(q) ?? [])
    if (questions.length === 0 || questions.length !== Math.min(raw.length, MAX_QUESTIONS)) {
      return { type: "text", text: "Mate suggested some places, but I couldn't read them." }
    }
    const { source } = v
    return { type: "place-choices", questions, source: typeof source === "string" ? source.slice(0, MAX_SOURCE) : "" }
  }

  if (v.type === "trip-times") {
    return parseTripTimes(v) ?? { type: "text", text: "Mate asked about the times, but I couldn't read them." }
  }
  if (v.type === "trip-plan") {
    const request = parseRequest(v.request)
    if (!request) return { type: "text", text: "Mate suggested a trip, but I couldn't read it." }
    if (v.departAt !== undefined && !isTime(v.departAt)) {
      return { type: "text", text: "Mate suggested a trip, but I couldn't read its time." }
    }
    const arrival = parseArrival(v.arrival)
    return {
      type: "trip-plan",
      ...(typeof v.tripId === "string" && UUID.test(v.tripId) && { tripId: v.tripId }),
      request,
      ...(v.departAt !== undefined && { departAt: v.departAt as string }),
      ...(arrival && { arrival }),
    }
  }
  return null // unknown type: nothing safe to show
}

/**
 * Agent output is untrusted. Keep only parts we understand, cap their size and
 * turn a malformed trip plan into a plain message. Never returns an empty list.
 */
export function parseMessageParts(input: unknown): MessagePart[] {
  const parts = Array.isArray(input) ? input.flatMap((p) => parsePart(p) ?? []) : []
  return parts.length > 0 ? parts : [{ type: "text", text: "Mate sent a reply I couldn't read." }]
}
