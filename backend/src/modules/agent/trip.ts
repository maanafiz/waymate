// The one place that checks a trip: its route, its times, what is missing, and the card.
import { AppError, NoRouteError } from '../../core/errors.js'
import type { ComputedRoute } from '../../providers/routeProvider.js'
import type { LatLng } from '../../shared/geo.js'
import type { TripRequest } from '../../shared/schemas.js'
import type { DraftPlace, TripDraft } from '../../shared/tripDraft.js'
import type { QuestionSlot } from './agent.schemas.js'
import { Refused } from './refused.js'
import { clockTime, isToday, timeLabel } from './time.js'
import { forTheAi, tripTimes } from './tripTimes.js'
import { isInTrip, tripPlaces, type TripPlan, type Turn } from './turn.js'

/** How long a stop takes when the person did not say. */
const STOP_MINUTES = 15

/** What the AI reads when they asked for more than the app can do. */
export const CANNOT = 'They also asked for something the app cannot check or do, so the trip may not match it. Say what, and that you cannot.'

const point = ({ name, lat, lng }: DraftPlace) => ({ label: name, lat, lng })

/** The drive to ask the map service for, once the start and the destination are known. */
export function routeRequest({ start, destination, stops }: TripDraft, location?: LatLng): TripRequest | undefined {
  const from = start ? { ...point(start), gps: false } : location && { label: 'Current location', ...location, gps: true }
  return from && destination && { from, stops: stops.map(point), to: point(destination) }
}

/** `before` is the trip without the change being made: what the app assumes about a new stop is said once. */
export async function planTrip(turn: Turn, before = turn.trip, notChosen: string[] = []): Promise<TripPlan> {
  const { trip, location, clock, places } = turn
  const named = (place: DraftPlace) => ({ id: places.add(place), name: place.name })
  const stops = trip.stops.map((s) => ({ ...s, minutes: s.minutes ?? STOP_MINUTES, isEstimate: s.minutes === undefined }))
  const stopMinutes = stops.reduce((sum, s) => sum + s.minutes, 0)
  const arriveBy = trip.arriveBy && Date.parse(trip.arriveBy)

  const request = routeRequest(trip, location)
  const route = request && (await routeOf(request, turn))
  const needs = missing(turn)
  if (route === 'no road') needs.push({ slot: 'destination', ask: 'No road reaches this trip. Ask for another place.' })

  let drive: object | string | undefined
  let times: ReturnType<typeof tripTimes> | undefined
  if (route === 'no answer') drive = 'not known: the map service is not answering'
  else if (typeof route === 'object') {
    const driveMinutes = Math.round(route.totalMinutes)
    times = tripTimes(trip, driveMinutes, stopMinutes, clock)
    drive = { driveMinutes, km: route.totalKm, totalMinutes: driveMinutes + stopMinutes, ...forTheAi(times.arrival, clock) }
  }

  // Written by code only. A place goes in by its id, never its name: a name could give orders.
  const dropped = tripPlaces(before).filter((p) => !isInTrip(p, trip)).map((p) => places.add(p))
  const toChoose = [...turn.searches.values()].filter((s) => s.match === 'several' && !s.places.some((p) => isInTrip(p, trip)))
  const open = [...new Set([...notChosen, ...toChoose.flatMap((s) => s.places.map((p) => places.add(p)))])]
  const replaced = (['leaveAt', 'arriveBy'] as const).filter((key) => turn.savedTrip[key] && !trip[key] && turn.givenTimes.size && !turn.givenTimes.has(key))
  const guessed = stops.filter((s) => s.isEstimate && !before.stops.some((b) => b.placeId === s.placeId)).map((s) => places.add(s))
  const late = !needs.length && times?.arrival.lateMinutes
  const next = [
    ...needs.map((n) => n.ask),
    ...(open.length ? [`${open.join(', ')}: not saved, because the person has not chosen yet. The app shows them. Ask which one, and do not list them.`] : []),
    ...(dropped.length ? [`${dropped.join(', ')}: no longer in the trip. Say so.`] : []),
    ...replaced.map((key) => `${key} ${timeLabel(Date.parse(turn.savedTrip[key]!), clock)}: no longer in the trip, because they gave a new time. Say so.`),
    ...(late ? [`They would be ${late} minutes late. Say so, and ask what they want to change.`] : []),
    ...(guessed.length ? [`${guessed.join(', ')}: ${STOP_MINUTES} minutes each is a guess. Say it, and ask if that is right.`] : []),
    ...(turn.otherWishes ? [CANNOT] : []),
  ]

  return {
    view: {
      start: trip.start ? named(trip.start) : location ? 'where they are' : 'not set',
      ...(trip.destination && { destination: named(trip.destination) }),
      ...(stops.length && { stops: stops.map((s) => ({ ...named(s), minutes: s.minutes, ...(s.isEstimate && { isEstimate: true }) })) }),
      ...(trip.leaveAt && { leaveAt: timeLabel(Date.parse(trip.leaveAt), clock) }),
      ...(arriveBy && { arriveBy: timeLabel(arriveBy, clock) }),
      ...(drive && { drive }),
      next: next.length ? next : ['Nothing is missing. The app shows the trip card once every choice is made.'],
    },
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
export function missing({ trip, location, clock, unclearTimes, searches }: Turn) {
  /** `ask` is how the AI is told. */
  const needs: { slot: QuestionSlot; ask: string }[] = []
  // Without a start there is nowhere to search around, so a destination they named could not be found yet.
  if (!trip.start && !location) needs.push({ slot: 'start', ask: 'Their location is off. Ask where they start.' })
  else if (!trip.destination) needs.push({ slot: 'destination', ask: 'Ask where they want to go.' })
  for (const { slot, match } of searches.values()) {
    if (match === 'personal' && !needs.some((n) => n.slot === slot)) needs.push({ slot, ask: `The ${slot} is a place only they know. Ask for its address.` })
  }
  for (const key of ['leaveAt', 'arriveBy'] as const) {
    const time = trip[key] && Date.parse(trip[key])
    const unclear = unclearTimes[key]
    if (unclear) {
      needs.push({ slot: 'time', ask: `${key} cannot be read. If they gave an exact time, send it like "3:30 pm" or "in 90 minutes". If not, ask for one.` })
    } else if (time && time <= clock.now) {
      needs.push({ slot: 'time', ask: `${key}: ${timeLabel(time, clock)} has passed. Say so, and ask for another time.` })
    }
  }
  return needs
}
