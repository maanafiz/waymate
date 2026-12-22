// update_trip: records what the person settled in the conversation's trip, then checks it. Routes only once the
// start and the destination are set. All maths is in code.
import { NoRouteError } from '../../../core/errors.js'
import type { RouteProvider } from '../../../providers/routeProvider.js'
import type { TripDraft } from '../../../shared/tripDraft.js'
import type { ArrivalCheck } from '../agent.schemas.js'
import { HERE } from '../placeRegistry.js'
import { STOP_MINUTES } from '../stopEstimates.js'
import { applyChanges, tripChanges } from '../tripDraft.js'
import { draftTimes, findRoute, planArrival, resolveDraft, stopTimes } from '../tripPlanning.js'
import { defineTool, type RunContext } from './registry.js'

export const updateTrip = (provider: RouteProvider) =>
  defineTool({
    name: 'update_trip',
    description:
      "Record what the person settled in the trip, then check it: the start, the destination, the stops and the times they said. Use it for each place once it is settled and for every time they say. Pass only what changes: a field you leave out is kept, null clears it, and stops replaces the whole list. To answer how long or when without changing anything, call it with no fields. It shows the person nothing and does not end your turn. Returns the trip, missing (what still needs settling, and which stop times are estimates), and once the start and destination are set: driveMinutes, km, legs, stopMinutes, totalMinutes, leave, arrival, and spareMinutes or lateMinutes. problem says what to ask them. If there is no driving route, it returns an error. Do not assume: repeat these numbers and never work out your own. Arrival is unknown without the person's local time.",
    status: 'Working out the trip…',
    args: tripChanges,
    async run(changes, ctx) {
      const next = applyChanges(ctx.trip, changes, ctx)
      if ('invalid' in next || 'error' in next) return next
      const before = ctx.trip
      ctx.trip = next
      try {
        return { output: await checkTrip(next, ctx, provider) }
      } catch (err) {
        // A trip with no driving route is not kept. Any other failure keeps what the person said.
        if (err instanceof NoRouteError) ctx.trip = before
        throw err
      }
    },
  })

/** The trip as the model reads it, with what is missing and, when it can be routed, the drive and the times. */
async function checkTrip(trip: TripDraft, ctx: RunContext, provider: RouteProvider) {
  const minutes = stopTimes(trip)
  const times = draftTimes(trip, ctx.localNow)
  const resolved = resolveDraft(trip, ctx)
  const missing = 'missing' in resolved ? [...resolved.missing] : []
  trip.stops.forEach((s, i) => {
    if (s.minutes === undefined) missing.push(`stop ${i + 1} (${s.place.name}) has no time: the ${s.purpose} estimate of ${STOP_MINUTES[s.purpose]} min is used`)
  })
  if (trip.vagueTime) missing.push(`the ${trip.vagueTime.about} time is vague ("${trip.vagueTime.said}")`)

  const output: Record<string, unknown> = {
    start: trip.start === HERE ? HERE : (trip.start?.name ?? null),
    destination: trip.destination?.name ?? null,
    stops: trip.stops.map((s, i) => ({ name: s.place.name, purpose: s.purpose, minutes: minutes[i].minutes, ...(minutes[i].isEstimate && { isEstimate: true }) })),
    ...(trip.leaveAt && { leaveAt: trip.leaveAt }),
    ...(trip.arriveBy && { arriveBy: trip.arriveBy }),
    missing,
    ...(times.problem && { problem: times.problem }),
  }
  if ('missing' in resolved) return output

  const route = await findRoute(provider, resolved.request, resolved.destination, ctx)
  const driveMinutes = Math.round(route.totalMinutes)
  const stopMinutes = minutes.reduce((sum, s) => sum + s.minutes, 0)
  const { localNow } = ctx
  // A vague time is worked out as leaving now, and missing says so.
  const check = planArrival(times.anchor ?? { type: 'leave', at: 'now' }, times.arriveBy, driveMinutes + stopMinutes, stopMinutes, localNow)
  return {
    ...output,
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
