import type { MessagePart } from "@/domain/chat"
import type { RoutePoint } from "@/domain/route"
import type { TripRequest } from "@/domain/trip"

const MAX_TEXT = 4000
const MAX_PLACE = 200
const MAX_STOPS = 10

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
  return { from: start, to: end, stops: stopPoints, ...(arriveBy !== undefined && { arriveBy }) }
}

function parsePart(v: unknown): MessagePart | null {
  if (!isRecord(v)) return null
  if (v.type === "text") {
    return typeof v.text === "string" && v.text.trim() ? { type: "text", text: v.text.slice(0, MAX_TEXT) } : null
  }
  if (v.type === "trip-plan") {
    const request = parseRequest(v.request)
    if (!request) return { type: "text", text: "Mate suggested a trip, but I couldn't read it." }
    if (v.departAt !== undefined && (typeof v.departAt !== "string" || Number.isNaN(Date.parse(v.departAt)))) {
      return { type: "text", text: "Mate suggested a trip, but I couldn't read its time." }
    }
    return { type: "trip-plan", request, ...(v.departAt !== undefined && { departAt: v.departAt as string }) }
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
