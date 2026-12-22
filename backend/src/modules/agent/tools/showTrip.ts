// show_trip: shows the conversation's trip to the person. Code picks the card: the trip times card while a time is
// missing or vague, otherwise the trip card they can start. Ends the turn. Never saves a trip.
import { z } from 'zod'
import { UpstreamError } from '../../../core/errors.js'
import type { RouteProvider } from '../../../providers/routeProvider.js'
import { tripRequestSchema } from '../../../shared/schemas.js'
import type { ArrivalCheck } from '../agent.schemas.js'
import { departureOf, draftTimes, findRoute, planArrival, resolveDraft, stopTimes, unsettled } from '../tripPlanning.js'
import { CallBudgetError, defineTool } from './registry.js'

export const showTrip = (provider: RouteProvider) =>
  defineTool({
    name: 'show_trip',
    description:
      'Show the trip to the person as a card. Use it once the start, the destination and every stop are settled. It shows the trip times card while a stop has no time or a time they mentioned is vague, otherwise the trip card they can start; a late plan is fine, the card shows how late. Takes nothing: it shows the trip as update_trip left it. Returns nothing now: this ends your turn. Confirmed times come with their next message, already in currentTrip. If the start or destination is not set, a time has passed or there is no driving route, it returns an error: say so and ask what to change. Do not assume you can save or start the trip: the person does, from the card.',
    status: 'Checking the trip…',
    args: z.object({}),
    async run(_args, ctx) {
      const { trip } = ctx
      const resolved = resolveDraft(trip, ctx)
      if ('missing' in resolved) return { error: `Not ready to show: ${resolved.missing.join('; ')}. Settle it with update_trip first.`, retryable: false }
      const times = draftTimes(trip, ctx.localNow)
      if (times.problem) return { error: times.problem, retryable: false }
      const minutes = stopTimes(trip)

      if (unsettled(trip) || !times.anchor) {
        return {
          end: {
            type: 'trip-times',
            stops: trip.stops.map((s, i) => ({ placeId: s.place.placeId, name: s.place.name, minutes: minutes[i].minutes })),
            // A time to choose is left empty: the card does not guess it.
            anchor: times.anchor ?? (times.unclear === 'arrive' ? { type: 'arriveBy', time: null } : { type: 'leave', at: null }),
          },
        }
      }

      const stopMinutes = minutes.reduce((sum, s) => sum + s.minutes, 0)
      const { anchor } = times
      const request = tripRequestSchema.parse({
        ...resolved.request,
        stops: resolved.request.stops.map((s, i) => ({ ...s, minutes: minutes[i].minutes })),
        arriveBy: anchor.type === 'arriveBy' ? anchor.time : times.arriveBy,
      })

      let arrival: ArrivalCheck | null = null
      if (ctx.localNow) {
        try {
          const route = await findRoute(provider, request, resolved.destination, ctx)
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
