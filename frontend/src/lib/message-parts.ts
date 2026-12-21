import type { ArrivalCheck, ChatPlace, MessagePart, PlaceChoice } from "@/domain/chat"
import type { RoutePoint } from "@/domain/route"
import type { TripRequest } from "@/domain/trip"

const MAX_TEXT = 4000
const MAX_PLACE = 200
const MAX_STOPS = 10
// The server's own limits: a place outside them would be refused when sent back.
const MAX_PLACE_ID = 500
const MAX_ADDRESS = 500
const MAX_CHOICES = 5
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

function parseChoice(v: unknown): PlaceChoice | null {
  const place = parseChatPlace(v)
  if (!place || !isRecord(v)) return null
  const { distanceM } = v
  return { ...place, distanceM: typeof distanceM === "number" && Number.isFinite(distanceM) && distanceM >= 0 ? distanceM : null }
}

/** The arrival check is extra: one that can't be read is left out and the plan still shows. */
function parseArrival(v: unknown): ArrivalCheck | null {
  if (!isRecord(v)) return null
  const { at, stopMinutes, spareMinutes, lateMinutes } = v
  if (typeof at !== "string" || Number.isNaN(Date.parse(at)) || !isMinutes(stopMinutes)) return null
  return {
    at,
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
  const stopPoints = stops.map(parsePlace)
  if (!stopPoints.every((p): p is RoutePoint => p !== null)) return null
  if (arriveBy !== undefined && (typeof arriveBy !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(arriveBy))) {
    return null
  }
  // Only the start can be the device's position.
  const gps = isRecord(from) && from.gps === true
  return {
    from: gps ? { ...start, gps } : start,
    to: end,
    stops: stopPoints,
    ...(arriveBy !== undefined && { arriveBy }),
  }
}

function parsePart(v: unknown): MessagePart | null {
  if (!isRecord(v)) return null
  if (v.type === "text") {
    return typeof v.text === "string" && v.text.trim() ? { type: "text", text: v.text.slice(0, MAX_TEXT) } : null
  }
  if (v.type === "place-choices") {
    const places = Array.isArray(v.places) ? v.places.flatMap((p) => parseChoice(p) ?? []).slice(0, MAX_CHOICES) : []
    const { question, source } = v
    if (typeof question !== "string" || !question.trim() || places.length === 0) {
      return { type: "text", text: "Mate suggested some places, but I couldn't read them." }
    }
    return {
      type: "place-choices",
      question: question.slice(0, MAX_TEXT),
      places,
      source: typeof source === "string" ? source.slice(0, MAX_SOURCE) : "",
    }
  }
  if (v.type === "trip-plan") {
    const request = parseRequest(v.request)
    if (!request) return { type: "text", text: "Mate suggested a trip, but I couldn't read it." }
    if (v.departAt !== undefined && (typeof v.departAt !== "string" || Number.isNaN(Date.parse(v.departAt)))) {
      return { type: "text", text: "Mate suggested a trip, but I couldn't read its time." }
    }
    const arrival = parseArrival(v.arrival)
    return {
      type: "trip-plan",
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
