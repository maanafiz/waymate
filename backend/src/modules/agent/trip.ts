// The one place that checks a trip: its route, its times, what is missing, and the card.
import { AppError, NoRouteError } from '../../core/errors.js'
import type { ComputedRoute } from '../../providers/routeProvider.js'
import type { LatLng } from '../../shared/geo.js'
import type { TripRequest } from '../../shared/schemas.js'
import type { DraftPlace, TripDraft } from '../../shared/tripDraft.js'
import { Refused } from './refused.js'
import { clockTime, isToday, timeLabel } from './time.js'
import { forTheAi, tripTimes } from './tripTimes.js'
import type { TripPlan, Turn } from './turn.js'

/** How long a stop takes when the person did not say. */
const STOP_MINUTES = 15

const point = ({ name, lat, lng }: DraftPlace) => ({ label: name, lat, lng })

/** The drive to ask the map service for, once the start and the destination are known. */
export function routeRequest({ start, destination, stops }: TripDraft, location?: LatLng): TripRequest | undefined {
  const from = start ? { ...point(start), gps: false } : location && { label: 'Current location', ...location, gps: true }
  return from && destination && { from, stops: stops.map(point), to: point(destination) }
}

export async function planTrip(turn: Turn): Promise<TripPlan> {
  const { trip, location, clock, places } = turn
  const named = (place: DraftPlace) => ({ id: places.add(place), name: place.name })
  const stops = trip.stops.map((s) => ({ ...s, minutes: s.minutes ?? STOP_MINUTES, isEstimate: s.minutes === undefined }))
  const stopMinutes = stops.reduce((sum, s) => sum + s.minutes, 0)
  const arriveBy = trip.arriveBy && Date.parse(trip.arriveBy)

  const request = routeRequest(trip, location)
  const route = request && (await routeOf(request, turn))
  const needs = missing(turn)
  if (route === 'no road') needs.push({ slot: 'destination', text: 'another place: no road reaches this trip', question: 'No road goes there. Where else?' })

  let drive: object | string | undefined
  let times: ReturnType<typeof tripTimes> | undefined
  if (route === 'no answer') drive = 'not known: the map service is not answering'
  else if (typeof route === 'object') {
    const driveMinutes = Math.round(route.totalMinutes)
    times = tripTimes(trip, driveMinutes, stopMinutes, clock)
    drive = { driveMinutes, km: route.totalKm, totalMinutes: driveMinutes + stopMinutes, ...forTheAi(times.arrival, clock) }
  }

  return {
    view: {
      start: trip.start ? named(trip.start) : location ? 'where they are' : 'not set',
      ...(trip.destination && { destination: named(trip.destination) }),
      ...(stops.length && { stops: stops.map((s) => ({ ...named(s), minutes: s.minutes, ...(s.isEstimate && { isEstimate: true }) })) }),
      ...(trip.leaveAt && { leaveAt: timeLabel(Date.parse(trip.leaveAt), clock) }),
      ...(arriveBy && { arriveBy: timeLabel(arriveBy, clock) }),
      ...(drive && { drive }),
      needs: needs.map((n) => n.text),
    },
    needs,
    noRoad: route === 'no road',
    ...(request &&
      !needs.length && {
        card: {
          type: 'trip-plan',
          request: {
            ...request,
            stops: stops.map((s) => ({ ...point(s), minutes: s.minutes })),
            // A started trip keeps a clock time for today, so another day's time stays off it.
            ...(arriveBy && isToday(arriveBy, clock) && { arriveBy: clockTime(arriveBy, clock) }),
          },
          ...times,
        },
      }),
  }
}

/** The route, or why there is none. The trip is still worth saving when the map service is down. */
async function routeOf(request: TripRequest, { maps, signal }: Turn): Promise<ComputedRoute | 'no road' | 'no answer'> {
  try {
    return await maps.route(request)
  } catch (err) {
    if (signal.aborted || !(err instanceof AppError || err instanceof Refused)) throw err
    return err instanceof NoRouteError ? 'no road' : 'no answer'
  }
}

/** What the person still has to say before there is a trip. A time must be exact and later than now, on any day. */
function missing({ trip, location, clock, unclearTimes }: Turn): TripPlan['needs'] {
  const needs: TripPlan['needs'] = []
  if (!trip.destination) needs.push({ slot: 'destination', text: 'a destination', question: 'Where do you want to go?' })
  if (!trip.start && !location) needs.push({ slot: 'start', text: 'a start: their location is off', question: 'Where are you starting from?' })
  for (const key of ['leaveAt', 'arriveBy'] as const) {
    const time = trip[key] && Date.parse(trip[key])
    const unclear = unclearTimes[key]
    if (unclear) {
      const text = `an exact ${key}: "${unclear}" cannot be read. If they gave an exact time, send it like "3:30 pm" or "in 90 minutes". If not, ask`
      needs.push({ slot: 'time', text, question: `What exact time do you mean by "${unclear}"?` })
    } else if (time && time <= clock.now) {
      const passed = `${timeLabel(time, clock)} has passed`
      needs.push({ slot: 'time', text: `${key} in the future: ${passed}`, question: `${passed}. What time works instead?` })
    }
  }
  return needs
}
