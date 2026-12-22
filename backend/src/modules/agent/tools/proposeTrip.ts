// propose_trip: hands back the final plan as a card for the person to check and start. Never saves.
import type { RouteProvider } from '../../../providers/routeProvider.js'
import { UpstreamError } from '../../../core/errors.js'
import { minutesUntil } from '../localTime.js'
import { CallBudgetError, defineTool } from './registry.js'
import { checkArrival, findRoute, resolveTrip, TIME_PASSED, tripArgs } from '../tripPlanning.js'

export const proposeTrip = (provider: RouteProvider) =>
  defineTool({
    name: 'propose_trip',
    description:
      'Show the person the planned trip as a card they can start. Use it once the start, the destination and any stops are settled. This ends your turn.',
    status: 'Checking the trip…',
    args: tripArgs,
    async run(args, ctx) {
      const trip = resolveTrip(args, ctx)
      if ('invalid' in trip) return trip
      const { localNow } = ctx
      if (args.arriveBy && localNow && minutesUntil(args.arriveBy, localNow.at, localNow.offset) === null) {
        return { error: TIME_PASSED, retryable: false }
      }

      const stopMinutes = trip.stops.reduce((sum, s) => sum + s.minutes, 0)
      let arrival = null
      if (localNow) {
        try {
          const route = await findRoute(provider, trip.request, trip.destination, ctx)
          arrival = checkArrival(args.arriveBy, Math.round(route.totalMinutes) + stopMinutes, stopMinutes, localNow)
        } catch (err) {
          // The card stands without the check. NoRouteError is different: there is no trip to show.
          if (ctx.signal.aborted || !(err instanceof UpstreamError || err instanceof CallBudgetError)) throw err
        }
      }
      return { end: { type: 'trip-plan', request: trip.request, ...(arrival && { arrival }) } }
    },
  })
