// ask_trip_times: a card for the times the trip still needs, filled in with what is known. Ends the turn.
import { resolveTimes, resolveTrip, stopTimes, tripArgs, unsettled } from '../tripPlanning.js'
import { defineTool } from './registry.js'

export const askTripTimes = () =>
  defineTool({
    name: 'ask_trip_times',
    description:
      "Show a card for the person to set the times still missing. Use it once every place is settled, when a stop has no exact time or a time they mentioned is vague; otherwise call propose_trip. Pass the trip and every time they said. Returns nothing now: this ends your turn. Their confirmed times come as CONTEXT confirmedTimes and override what you pass. Do not guess a time they did not say.",
    args: tripArgs,
    async run(args, ctx) {
      const trip = resolveTrip(args, ctx)
      if ('invalid' in trip) return trip
      const times = resolveTimes(args, trip.stops, ctx)
      if ('error' in times) return { error: times.error, retryable: false }
      if (times.problem) return { error: times.problem, retryable: false }
      if (!unsettled(times)) return { error: 'Every time is already settled. Call propose_trip.', retryable: false }

      const minutes = stopTimes(times)
      return {
        end: {
          type: 'trip-times',
          stops: times.stops.map((s, i) => ({ placeId: s.placeId, name: s.name, minutes: minutes[i].minutes })),
          // A time to choose is left empty: the card does not guess it.
          anchor: times.anchor ?? (times.unclear === 'arrive' ? { type: 'arriveBy', time: null } : { type: 'leave', at: null }),
        },
      }
    },
  })
