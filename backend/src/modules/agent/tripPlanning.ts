// What the route, trip times and trip card tools share: ids to a trip, the times it runs on, the route and the arrival.
// Every number here is worked out in code: the model only passes what the person said.
import { z } from 'zod'
import type { ComputedRoute, RouteProvider } from '../../providers/routeProvider.js'
import { hhmm, stopMinutes, tripRequestSchema, type TripRequest } from '../../shared/schemas.js'
import type { ArrivalCheck, KnownPlace, TimeAnchor } from './agent.schemas.js'
import { HERE } from './placeRegistry.js'
import { clockAfter, localIso, minutesUntil } from './localTime.js'
import { STOP_MINUTES, stopKind } from './stopEstimates.js'
import type { RunContext } from './tools/registry.js'

const TODAY = 'Trips can only be planned for today.'

export const tripArgs = z.object({
  from: z.string().describe('Where the trip starts: "here" for where the person is now, or a place id (p1, p2, ...) from an earlier tool result or the CONTEXT'),
  stops: z
    .array(
      z.object({
        id: z.string().describe('A place id (p1, p2, ...) from an earlier tool result or the CONTEXT, or "here" for where the person is now. Never made up'),
        kind: stopKind.default('other').describe('What the stop is for. Only sets the estimate when the person gave no time'),
        minutes: stopMinutes
          .optional()
          .describe('How long the person said they will stay, in exact minutes ("half an hour" is 30). Leave out if they did not say, or said it vaguely ("a quick stop")'),
      }),
    )
    .max(8)
    .default([])
    .describe('Stops on the way, in order'),
  to: z.string().describe('The destination: a place id (p1, p2, ...) from an earlier tool result or the CONTEXT, or "here" to come back to where the person is now. If it has no id yet, call search_places first'),
  leaveAt: hhmm.optional().describe(`24-hour HH:mm, only if the person said exactly when they leave. "at 3" is the next 3 o'clock. ${TODAY}`),
  leaveInMinutes: z
    .number()
    .int()
    .min(0)
    .max(720)
    .optional()
    .describe('If the person said they leave in so many minutes ("in half an hour" is 30). The app works out the clock time'),
  arriveBy: hhmm.optional().describe(`24-hour HH:mm, only if the person said exactly when they must arrive. "by 4" is the next 4 o'clock. ${TODAY}`),
  arriveInMinutes: z
    .number()
    .int()
    .min(1)
    .max(720)
    .optional()
    .describe('If the person said they must be there within so many minutes ("in 20 minutes" is 20). The app works out the clock time'),
  vagueTime: z
    .object({ about: z.enum(['leave', 'arrive']), said: z.string().trim().min(1).max(100) })
    .optional()
    .describe('A time the person mentioned but not exactly ("this afternoon", "around 4", "before lunch"): whether it is about leaving or arriving, and their words'),
  day: z.enum(['today', 'other']).default('today').describe(`"other" if the person means another day, such as tomorrow. ${TODAY}`),
})
export type TripArgs = z.infer<typeof tripArgs>

export const TIME_PASSED =
  'That arrive-by time is not within the next 12 hours, so it has passed or is too far ahead. Tell the person and ask which time they mean.'
export const LEAVE_PASSED =
  'That leave time is not within the next 12 hours, so it has passed or is too far ahead. Tell the person and ask which time they mean.'
export const TODAY_ONLY = `${TODAY} Tell the person, and ask about a trip for today.`
export const TIMES_UNSETTLED =
  'Not every time is settled: a stop has no exact time, or a time the person mentioned is not exact. Call ask_trip_times so they can set them.'

/** A stop of the trip, with the place behind its id. */
export interface TripStop {
  place: KnownPlace
  kind: z.infer<typeof stopKind>
  /** As the person said it. */
  minutes?: number
}

/** The trip behind the ids, or what was wrong with them. */
export function resolveTrip({ from, stops, to }: Pick<TripArgs, 'from' | 'stops' | 'to'>, ctx: RunContext) {
  const unknown = (id: string) => ctx.places.refuse(id)
  const noLocation = { invalid: "The person's location is not available, so \"here\" cannot be used. Ask where they mean." }
  const start = ctx.places.start(from)
  if (!start) return from === HERE ? noLocation : unknown(from)
  const points: KnownPlace[] = []
  // "here" works in every slot: a stop or the destination can be where the person is now ("come back here").
  for (const id of [...stops.map((s) => s.id), to]) {
    const place = id === HERE ? ctx.places.here() : ctx.places.get(id)
    if (!place) return id === HERE ? noLocation : unknown(id)
    points.push(place)
  }
  const destination: KnownPlace = points.at(-1)!
  const toPoint = (p: KnownPlace) => ({ label: p.name, lat: p.lat, lng: p.lng })
  const request: TripRequest = tripRequestSchema.parse({ from: start, stops: points.slice(0, -1).map(toPoint), to: toPoint(destination) })
  const tripStops: TripStop[] = stops.map((s, i) => ({ place: points[i], kind: s.kind, ...(s.minutes !== undefined && { minutes: s.minutes }) }))
  return { request, destination, stops: tripStops }
}

/** When the trip runs and how long each stop takes, from the card the person confirmed or else from their words. */
export interface TripTimes {
  stops: { placeId: string; name: string; kind: TripStop['kind']; minutes?: number }[]
  /** Unset when a time was mentioned but is not exact. */
  anchor?: TimeAnchor
  /** With a leave time: an arrive-by time the trip is checked against. */
  arriveBy?: string
  /** What the unclear time is about, when `anchor` is unset. */
  unclear?: 'leave' | 'arrive'
  /** Set when a time has passed: what to tell the model. */
  problem?: string
}

export function resolveTimes(args: TripArgs, stops: TripStop[], ctx: RunContext): TripTimes | { error: string } {
  if (args.day === 'other') return { error: TODAY_ONLY }
  const { localNow, confirmedTimes: confirmed } = ctx
  // Relative times become clock times here, never in the model. Without the person's clock they are not exact.
  const after = (minutes: number | undefined) => (minutes === undefined || !localNow ? undefined : clockAfter(localNow.at, localNow.offset, minutes))
  const leave = args.leaveAt ?? (args.leaveInMinutes === 0 ? 'now' : after(args.leaveInMinutes))
  const arrive = args.arriveBy ?? after(args.arriveInMinutes)

  const times: TripTimes = {
    stops: stops.map((s) => {
      const set = confirmed?.stops.find((c) => c.placeId === s.place.placeId)
      const minutes = set?.minutes ?? s.minutes
      return { placeId: s.place.placeId, name: s.place.name, kind: s.kind, ...(minutes !== undefined && { minutes }) }
    }),
  }
  if (confirmed?.anchor) {
    times.anchor = confirmed.anchor
    if (confirmed.anchor.type === 'leave' && arrive) times.arriveBy = arrive
  } else if (leave) {
    // With both, the departure leads and the arrival is checked.
    times.anchor = { type: 'leave', at: leave }
    if (arrive) times.arriveBy = arrive
  } else if (arrive) {
    times.anchor = { type: 'arriveBy', time: arrive }
  } else if (args.vagueTime || args.leaveInMinutes !== undefined || args.arriveInMinutes !== undefined) {
    times.unclear = args.vagueTime?.about ?? (args.arriveInMinutes !== undefined ? 'arrive' : 'leave')
  } else {
    // No time mentioned at all: leave now.
    times.anchor = { type: 'leave', at: 'now' }
  }

  if (localNow) {
    const passed = (time: string) => minutesUntil(time, localNow.at, localNow.offset) === null
    const { anchor } = times
    if (anchor?.type === 'leave' && anchor.at !== 'now' && passed(anchor.at)) times.problem = LEAVE_PASSED
    const by = anchor?.type === 'arriveBy' ? anchor.time : times.arriveBy
    if (!times.problem && by && passed(by)) times.problem = TIME_PASSED
  }
  return times
}

/** True while the person still has a time to set: the trip times card's job. */
export const unsettled = (times: TripTimes) => !times.anchor || times.stops.some((s) => s.minutes === undefined)

/** Each stop's minutes: as set or said, or the estimate for its kind. */
export const stopTimes = (times: TripTimes) =>
  times.stops.map((s) => ({ name: s.name, minutes: s.minutes ?? STOP_MINUTES[s.kind], isEstimate: s.minutes === undefined }))

/** A trip request without anything that does not change the route, so the same drive is looked up once. */
const routeOnly = ({ arriveBy, ...request }: TripRequest): TripRequest => ({ ...request, stops: request.stops.map(({ minutes, ...stop }) => stop) })

/** The route for a trip, asked for once per turn however often the tools need it. */
export async function findRoute(provider: RouteProvider, request: TripRequest, destination: KnownPlace, ctx: RunContext): Promise<ComputedRoute> {
  const drive = routeOnly(request)
  const key = JSON.stringify(drive)
  let route = ctx.routes.get(key)
  if (!route) {
    ctx.spend()
    route = await provider.computeRoute(drive, ctx.signal)
    ctx.routes.set(key, route)
  }
  ctx.routed(destination)
  return route
}

const MINUTE = 60_000

/**
 * The trip's times on the person's clock: when it leaves and arrives, and how it fits an arrive-by time.
 * `totalMinutes` is driving plus stops. Null without the person's local time or a settled time.
 */
export function planArrival(
  anchor: TimeAnchor | undefined,
  arriveBy: string | undefined,
  totalMinutes: number,
  stopMinutes: number,
  localNow: RunContext['localNow'],
): ArrivalCheck | null {
  if (!localNow || !anchor) return null
  const { at, offset } = localNow
  // From the start of the minute, so the times and the minutes to spare agree.
  const start = Math.floor(at.getTime() / MINUTE) * MINUTE
  const moment = (time: string) => {
    const ahead = minutesUntil(time, at, offset)
    return ahead === null ? null : start + ahead * MINUTE
  }
  const iso = (ms: number) => localIso(new Date(ms), offset)
  const fit = (check: ArrivalCheck, spare: number) => {
    if (spare >= 0) check.spareMinutes = spare
    else check.lateMinutes = -spare
    return check
  }

  if (anchor.type === 'leave') {
    const leaveMs = anchor.at === 'now' ? start : moment(anchor.at)
    if (leaveMs === null) return null
    const arriveMs = leaveMs + totalMinutes * MINUTE
    const check: ArrivalCheck = { at: iso(arriveMs), stopMinutes, ...(anchor.at !== 'now' && { leaveAt: iso(leaveMs) }) }
    const byMs = arriveBy ? moment(arriveBy) : null
    return byMs === null ? check : fit(check, (byMs - arriveMs) / MINUTE)
  }

  const byMs = moment(anchor.time)
  if (byMs === null) return null
  const leaveByMs = byMs - totalMinutes * MINUTE
  // Leaving by then arrives on time; already past it, leaving now is late.
  const arriveMs = leaveByMs >= start ? byMs : start + totalMinutes * MINUTE
  return fit({ at: iso(arriveMs), stopMinutes, leaveBy: iso(leaveByMs) }, (leaveByMs - start) / MINUTE)
}

/** The departure to put on the trip card, when it is not now. */
export const departureOf = (check: ArrivalCheck | null) => check?.leaveAt ?? (check?.leaveBy && check.lateMinutes === undefined ? check.leaveBy : undefined)
