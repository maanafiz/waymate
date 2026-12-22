// What the trip tools share: the draft as a route request, the times it runs on, the route and the arrival.
// Every number here is worked out in code: the model only says what the person said.
import type { ComputedRoute, RouteProvider } from '../../providers/routeProvider.js'
import { tripRequestSchema, type TripRequest } from '../../shared/schemas.js'
import type { TripDraft } from '../../shared/tripDraft.js'
import type { ArrivalCheck, KnownPlace, TimeAnchor } from './agent.schemas.js'
import { localIso, minutesUntil } from './localTime.js'
import { HERE } from './placeRegistry.js'
import { STOP_MINUTES } from './stopEstimates.js'
import type { RunContext } from './tools/registry.js'

export const TIME_PASSED =
  'That arrive-by time has passed or is too far ahead: trips are for today only. Tell the person and ask which time they mean.'
export const LEAVE_PASSED =
  'That leave time has passed or is too far ahead: trips are for today only. Tell the person and ask which time they mean.'
export const TODAY_ONLY = 'Trips can only be planned for today. Tell the person, and ask about a trip for today.'
/** What the model is told when it uses "here" without the person's location. */
export const NO_HERE = 'startLocation is "not available", so "here" cannot be used: use a place id, or ask the person where they mean.'

/** The draft as a route request, or what it still needs before it is one. */
export function resolveDraft(trip: TripDraft, ctx: RunContext): { request: TripRequest; destination: KnownPlace } | { missing: string[] } {
  const missing: string[] = []
  const start =
    trip.start === HERE
      ? ctx.places.start(HERE)
      : trip.start && { label: trip.start.name, lat: trip.start.lat, lng: trip.start.lng, gps: false }
  if (!trip.start) missing.push('start not set')
  else if (!start) missing.push('the start is "here" but startLocation is not available: ask where they are starting')
  if (!trip.destination) missing.push('destination not set')
  if (!start || !trip.destination) return { missing }
  const point = (p: KnownPlace) => ({ label: p.name, lat: p.lat, lng: p.lng })
  const request = tripRequestSchema.parse({ from: start, stops: trip.stops.map((s) => point(s.place)), to: point(trip.destination) })
  return { request, destination: trip.destination }
}

/** When the trip runs, from the draft. */
export interface TripTimes {
  /** Unset when the time they mentioned is not exact. */
  anchor?: TimeAnchor
  /** With a leave time: an arrive-by time the trip is checked against. */
  arriveBy?: string
  /** What the vague time is about, when `anchor` is unset. */
  unclear?: 'leave' | 'arrive'
  /** Set when a time has passed: what to tell the model. */
  problem?: string
}

export function draftTimes(trip: TripDraft, localNow: RunContext['localNow']): TripTimes {
  const times: TripTimes = {}
  if (trip.vagueTime) times.unclear = trip.vagueTime.about
  else if (trip.leaveAt) {
    // With both, the departure leads and the arrival is checked.
    times.anchor = { type: 'leave', at: trip.leaveAt }
    if (trip.arriveBy) times.arriveBy = trip.arriveBy
  } else if (trip.arriveBy) times.anchor = { type: 'arriveBy', time: trip.arriveBy }
  // No time at all: leave now.
  else times.anchor = { type: 'leave', at: 'now' }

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
export const unsettled = (trip: TripDraft) => !!trip.vagueTime || trip.stops.some((s) => s.minutes === undefined)

/** Each stop's minutes: as said, or the estimate for its purpose. */
export const stopTimes = (trip: TripDraft) =>
  trip.stops.map((s) => ({ name: s.place.name, minutes: s.minutes ?? STOP_MINUTES[s.purpose], isEstimate: s.minutes === undefined }))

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

/** The drive and its times for a trip that has a start and a destination: everything the model repeats, worked out here. */
export async function driveCheck(trip: TripDraft, resolved: { request: TripRequest; destination: KnownPlace }, ctx: RunContext, provider: RouteProvider) {
  const minutes = stopTimes(trip)
  const times = draftTimes(trip, ctx.localNow)
  const route = await findRoute(provider, resolved.request, resolved.destination, ctx)
  const driveMinutes = Math.round(route.totalMinutes)
  const stopMinutes = minutes.reduce((sum, s) => sum + s.minutes, 0)
  const { localNow } = ctx
  // A vague time is worked out as leaving now, and the model is told so.
  const check = planArrival(times.anchor ?? { type: 'leave', at: 'now' }, times.arriveBy, driveMinutes + stopMinutes, stopMinutes, localNow)
  return {
    driveMinutes,
    km: route.totalKm,
    legs: route.stops.map((s) => ({ to: s.label, km: s.legKm, minutes: s.legMinutes })),
    stopMinutes,
    totalMinutes: driveMinutes + stopMinutes,
    ...(check && localNow ? timesFor(check, localNow) : { arrival: "Unknown: the person's local time is not available" }),
    ...(times.unclear && { timeNotSettled: 'The time the person mentioned is not exact, so this assumes leaving now.' }),
  }
}

/** The check as the model reads it: "14:36", or with the date when that is another day. */
function timesFor(check: ArrivalCheck, { at, offset }: { at: Date; offset: number }) {
  const today = new Date(at.getTime() + offset * 60_000).toISOString().slice(0, 10)
  const clock = (iso: string) => (iso.slice(0, 10) === today ? iso.slice(11, 16) : `${iso.slice(11, 16)} on ${iso.slice(0, 10)}`)
  return {
    leave: check.leaveBy ? `by ${clock(check.leaveBy)}` : check.leaveAt ? clock(check.leaveAt) : 'now',
    arrival: clock(check.at),
    ...(check.spareMinutes !== undefined && { spareMinutes: check.spareMinutes }),
    ...(check.lateMinutes !== undefined && { lateMinutes: check.lateMinutes }),
  }
}
