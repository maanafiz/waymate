// propose_trip: hands back the final plan as a card for the person to check and start. Never saves.
import { UpstreamError } from '../../../core/errors.js'
import type { RouteProvider } from '../../../providers/routeProvider.js'
import { tripRequestSchema } from '../../../shared/schemas.js'
import type { ArrivalCheck } from '../agent.schemas.js'
import { departureOf, findRoute, planArrival, resolveTimes, resolveTrip, TIMES_UNSETTLED, tripArgs, unsettled } from '../tripPlanning.js'
import { CallBudgetError, defineTool } from './registry.js'

export const proposeTrip = (provider: RouteProvider) =>
  defineTool({
    name: 'propose_trip',
    description:
      "Show the finished trip as a card they can start. Use it once every place is settled, every stop has an exact time and any time they mentioned is exact; otherwise it refuses and tells you to call ask_trip_times. A late plan is fine: the card shows how late. Pass the trip and the times they said; confirmedTimes override them. Returns nothing more: this ends your turn. The card shows the stops with their minutes, and when to leave and arrive when known. If there is no driving route, it returns an error: say so and ask what to change. Do not assume you can save or start the trip: the person does, from the card.",
    status: 'Checking the trip…',
    args: tripArgs,
    async run(args, ctx) {
      const trip = resolveTrip(args, ctx)
      if ('invalid' in trip) return trip
      const times = resolveTimes(args, trip.stops, ctx)
      if ('error' in times) return { error: times.error, retryable: false }
      if (times.problem) return { error: times.problem, retryable: false }
      // Enforced here, not left to the prompt: the card carries only times the person gave.
      if (unsettled(times) || !times.anchor) return { error: TIMES_UNSETTLED, retryable: false }

      const minutes = times.stops.map((s) => s.minutes!)
      const stopMinutes = minutes.reduce((sum, m) => sum + m, 0)
      const { anchor } = times
      const request = tripRequestSchema.parse({
        ...trip.request,
        stops: trip.request.stops.map((s, i) => ({ ...s, minutes: minutes[i] })),
        arriveBy: anchor.type === 'arriveBy' ? anchor.time : times.arriveBy,
      })

      let arrival: ArrivalCheck | null = null
      if (ctx.localNow) {
        try {
          const route = await findRoute(provider, request, trip.destination, ctx)
          arrival = planArrival(anchor, times.arriveBy, Math.round(route.totalMinutes) + stopMinutes, stopMinutes, ctx.localNow)
        } catch (err) {
          // The card stands without the check. NoRouteError is different: there is no trip to show.
          if (ctx.signal.aborted || !(err instanceof UpstreamError || err instanceof CallBudgetError)) throw err
        }
        // A set departure does not need the route.
        if (!arrival && anchor.type === 'leave' && anchor.at !== 'now') arrival = planArrival(anchor, undefined, 0, stopMinutes, ctx.localNow)
      }
      const departAt = departureOf(arrival)
      // Without a route the check above only knows the departure, so only that is kept.
      const checked = arrival && arrival.at !== departAt ? arrival : null
      return { end: { type: 'trip-plan', request, ...(departAt && { departAt }), ...(checked && { arrival: checked }) } }
    },
  })
