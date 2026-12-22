// compute_route: legs, km, minutes, the stops and the trip's times, through the route provider. All maths is in code.
import type { RouteProvider } from '../../../providers/routeProvider.js'
import type { ArrivalCheck } from '../agent.schemas.js'
import { findRoute, planArrival, resolveTimes, resolveTrip, stopTimes, tripArgs } from '../tripPlanning.js'
import { defineTool } from './registry.js'

export const computeRoute = (provider: RouteProvider) =>
  defineTool({
    name: 'compute_route',
    description:
      "Work out the drive for a trip: drive time, road distance, and when it arrives. Use it to answer how long, how far or when, and to check a plan. It shows the person nothing and does not end your turn. Pass the trip and the times they said; confirmedTimes override them. Returns driveMinutes, km, legs, stops with their minutes (isEstimate where they gave no time), totalMinutes, leave, arrival, and spareMinutes or lateMinutes. timeNotSettled means a time was vague, so it assumed leaving now; problem says what to ask them. If there is no driving route, it returns an error. Do not assume: repeat these numbers and never work out your own. Arrival is unknown without the person's local time.",
    status: 'Working out the route…',
    args: tripArgs,
    async run(args, ctx) {
      const trip = resolveTrip(args, ctx)
      if ('invalid' in trip) return trip
      const times = resolveTimes(args, trip.stops, ctx)
      if ('error' in times) return { error: times.error, retryable: false }
      const route = await findRoute(provider, trip.request, trip.destination, ctx)

      const driveMinutes = Math.round(route.totalMinutes)
      const stops = stopTimes(times)
      const stopMinutes = stops.reduce((sum, s) => sum + s.minutes, 0)
      const { localNow } = ctx
      // A time not settled yet is worked out as leaving now, and the model is told so.
      const check = planArrival(times.anchor ?? { type: 'leave', at: 'now' }, times.arriveBy, driveMinutes + stopMinutes, stopMinutes, localNow)
      return {
        output: {
          driveMinutes,
          stopMinutes,
          totalMinutes: driveMinutes + stopMinutes,
          km: route.totalKm,
          legs: route.stops.map((s) => ({ to: s.label, km: s.legKm, minutes: s.legMinutes })),
          stops,
          ...(check && localNow ? timesFor(check, localNow) : { arrival: "Unknown: the person's local time is not available" }),
          ...(times.unclear && { timeNotSettled: 'The time the person mentioned is not exact, so this assumes leaving now.' }),
          ...(times.problem && { problem: times.problem }),
        },
      }
    },
  })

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
