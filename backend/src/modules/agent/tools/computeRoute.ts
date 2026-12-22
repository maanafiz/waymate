// compute_route: legs, km, minutes and the arrive-by check, through the route provider. All maths is in code.
import type { RouteProvider } from '../../../providers/routeProvider.js'
import { minutesUntil } from '../localTime.js'
import { defineTool } from './registry.js'
import { checkArrival, findRoute, resolveTrip, TIME_PASSED, tripArgs } from '../tripPlanning.js'

export const computeRoute = (provider: RouteProvider) =>
  defineTool({
    name: 'compute_route',
    description:
      'Drive time, distance and, leaving now, arrival time for a trip with its stops. With arriveBy, also the minutes to spare or late.',
    status: 'Working out the route…',
    args: tripArgs,
    async run(args, ctx) {
      const trip = resolveTrip(args, ctx)
      if ('invalid' in trip) return trip
      const route = await findRoute(provider, trip.request, trip.destination, ctx)

      const driveMinutes = Math.round(route.totalMinutes)
      const stopMinutes = trip.stops.reduce((sum, s) => sum + s.minutes, 0)
      const { localNow } = ctx
      const check = checkArrival(args.arriveBy, driveMinutes + stopMinutes, stopMinutes, localNow)
      const passed = args.arriveBy && localNow && minutesUntil(args.arriveBy, localNow.at, localNow.offset) === null
      return {
        output: {
          driveMinutes,
          stopMinutes,
          totalMinutes: driveMinutes + stopMinutes,
          km: route.totalKm,
          legs: route.stops.map((s) => ({ to: s.label, km: s.legKm, minutes: s.legMinutes })),
          stops: trip.stops,
          ...(check
            ? {
                // "14:36", or with the date when that is another day.
                arrival: check.at.slice(0, 10) === localDate(localNow!) ? check.at.slice(11, 16) : `${check.at.slice(11, 16)} on ${check.at.slice(0, 10)}`,
                ...(check.spareMinutes !== undefined && { spareMinutes: check.spareMinutes }),
                ...(check.lateMinutes !== undefined && { lateMinutes: check.lateMinutes }),
              }
            : { arrival: "Unknown: the person's local time is not available" }),
          ...(passed && { problem: TIME_PASSED }),
        },
      }
    },
  })

const localDate = ({ at, offset }: { at: Date; offset: number }) => new Date(at.getTime() + offset * 60_000).toISOString().slice(0, 10)
