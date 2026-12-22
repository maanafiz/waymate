// The conversation's trip as the agent changes it: merge-patch changes from update_trip, times confirmed on the
// card, and the trip as the model reads it. Saved by agent.service once a turn succeeds.
import { z } from 'zod'
import { stopMinutes } from '../../shared/schemas.js'
import { stopPurpose, type DraftPlace, type TripDraft } from '../../shared/tripDraft.js'
import type { ConfirmedTimes } from './agent.schemas.js'
import { clockAfter, readClock, SAID_TIME, soonestToday } from './localTime.js'
import { HERE, type PlaceRegistry } from './placeRegistry.js'
import { STOP_MINUTES } from './stopEstimates.js'
import { LEAVE_PASSED, NO_HERE, TIME_PASSED, TODAY_ONLY } from './tripPlanning.js'
import type { RunContext, ToolOutcome } from './tools/registry.js'

const HERE_NOTE = 'only when startLocation is available'
/** A leave or arrive-by time as the person said it. */
const saidTime = z.string().trim().regex(SAID_TIME, 'Use H:mm, with am or pm if they said it')
const SAID_NOTE = 'as H:mm, with am or pm if they said it (e.g. "3:00", "3:30 pm", "15:30"); only if said exactly. Without am or pm, the app takes the soonest such time still ahead today'

/** update_trip's arguments. A field left out is kept, null clears it, and stops replaces the whole list. */
export const tripChanges = z.object({
  start: z.string().nullable().optional().describe(`The trip's start: a place id, or "here" (${HERE_NOTE})`),
  destination: z.string().nullable().optional().describe(`The trip's destination: a place id, or "here" (${HERE_NOTE})`),
  stops: z
    .array(
      z.object({
        id: z.string().describe(`A place id, or "here" (${HERE_NOTE}). Never made up`),
        purpose: stopPurpose.optional().describe('What the stop is for; sets the estimate when no time was given. A search result suggests one'),
        minutes: stopMinutes
          .nullable()
          .optional()
          .describe('Exact minutes they said ("half an hour" is 30); leave out if they did not say, or said it vaguely'),
      }),
    )
    .max(8)
    .optional()
    .describe('Every stop on the way, in order: this list replaces the stops. A stop sent again keeps its purpose and minutes unless you change them'),
  leaveAt: saidTime.nullable().optional().describe(`When they leave, ${SAID_NOTE}`),
  leaveInMinutes: z.number().int().min(0).max(720).optional().describe('If they said "in N minutes" (0 is now); the app works out the clock time'),
  arriveBy: saidTime.nullable().optional().describe(`When they must arrive, ${SAID_NOTE}`),
  arriveInMinutes: z.number().int().min(1).max(720).optional().describe('If they said "in N minutes"; the app works out the clock time'),
  vagueTime: z
    .object({
      about: z.enum(['leave', 'arrive']).describe('"leave" or "arrive": what the vague time is for'),
      said: z.string().trim().min(1).max(100).describe('Their exact words'),
    })
    .nullable()
    .optional()
    .describe('A time they mentioned vaguely ("this afternoon", "around 4")'),
  day: z.enum(['today', 'other']).optional().describe('"other" if they mean another day; trips are for today only'),
})
export type TripChanges = z.infer<typeof tripChanges>

type Refusal = Extract<ToolOutcome, { invalid: string } | { error: string }>

/** A place for the draft: an id the model has seen, or "here" as a snapshot of where the person is now. */
function placeFor(id: string, places: PlaceRegistry): DraftPlace | Refusal {
  if (id === HERE) return places.here() ?? { invalid: NO_HERE }
  return places.get(id) ?? places.refuse(id)
}

const isRefusal = (x: object): x is Refusal => 'invalid' in x || 'error' in x

/** The draft with these changes, or why they cannot be made. The draft passed in is not changed. */
export function applyChanges(trip: TripDraft, changes: TripChanges, ctx: RunContext): TripDraft | Refusal {
  if (changes.day === 'other') return { error: TODAY_ONLY, retryable: false }
  const next = structuredClone(trip)
  const { places, localNow } = ctx

  if (changes.start === null) delete next.start
  else if (changes.start === HERE) {
    if (!places.location) return { invalid: NO_HERE }
    next.start = HERE
  } else if (changes.start !== undefined) {
    const place = placeFor(changes.start, places)
    if (isRefusal(place)) return place
    next.start = place
  }

  if (changes.destination === null) delete next.destination
  else if (changes.destination !== undefined) {
    const place = placeFor(changes.destination, places)
    if (isRefusal(place)) return place
    next.destination = place
  }

  if (changes.stops) {
    const stops: TripDraft['stops'] = []
    for (const s of changes.stops) {
      const place = placeFor(s.id, places)
      if (isRefusal(place)) return place
      if (stops.some((t) => t.place.placeId === place.placeId)) return { invalid: `${place.name} is in stops twice. List each stop once.` }
      const before = trip.stops.find((t) => t.place.placeId === place.placeId)
      const minutes = s.minutes === null ? undefined : (s.minutes ?? before?.minutes)
      stops.push({ place, purpose: s.purpose ?? before?.purpose ?? 'other', ...(minutes !== undefined && { minutes }) })
    }
    next.stops = stops
  }

  // An exact time settles a vague one. A time from now becomes a clock time here, never in the model;
  // without the person's clock it is not exact.
  const relative = (about: 'leave' | 'arrive', minutes: number) =>
    localNow ? clockAfter(localNow.at, localNow.offset, minutes) : ((next.vagueTime = { about, said: `in ${minutes} minutes` }), undefined)
  const set = (key: 'leaveAt' | 'arriveBy', value: string | null | undefined) => {
    if (value === undefined) return
    if (value === null) delete next[key]
    else {
      next[key] = value
      delete next.vagueTime
    }
  }
  // A said time becomes a 24-hour time here: "3:00" is whichever of 03:00 and 15:00 comes first today.
  for (const [key, about] of [['leaveAt', 'leave'], ['arriveBy', 'arrive']] as const) {
    const said = changes[key]
    if (said === undefined || said === null) {
      set(key, said)
      continue
    }
    const read = readClock(said)
    if (!read) return { invalid: `"${said}" is not a time: use H:mm, with am or pm if they said it` }
    if ('exact' in read) set(key, read.exact)
    else if (localNow) {
      const time = soonestToday(read.either, localNow.at, localNow.offset)
      if (!time) return { error: about === 'leave' ? LEAVE_PASSED : TIME_PASSED, retryable: false }
      set(key, time)
    } else {
      // Without the person's clock, which of the two they mean is not known: the trip times card asks.
      delete next[key]
      next.vagueTime = { about, said }
    }
  }
  if (changes.leaveInMinutes === 0) {
    delete next.leaveAt
    delete next.vagueTime
  } else if (changes.leaveInMinutes !== undefined) set('leaveAt', relative('leave', changes.leaveInMinutes))
  if (changes.arriveInMinutes !== undefined) set('arriveBy', relative('arrive', changes.arriveInMinutes))
  if (changes.vagueTime === null) delete next.vagueTime
  else if (changes.vagueTime) {
    next.vagueTime = changes.vagueTime
    delete next[changes.vagueTime.about === 'leave' ? 'leaveAt' : 'arriveBy']
  }
  return next
}

/** The draft with the times the person set on the trip times card: they win over anything said before. */
export function withConfirmedTimes(trip: TripDraft, confirmed: ConfirmedTimes): TripDraft {
  const next = structuredClone(trip)
  for (const stop of next.stops) {
    const set = confirmed.stops.find((c) => c.placeId === stop.place.placeId)
    if (set) stop.minutes = set.minutes
  }
  const { anchor } = confirmed
  if (anchor) {
    delete next.vagueTime
    if (anchor.type === 'arriveBy') {
      next.arriveBy = anchor.time
      delete next.leaveAt
    } else if (anchor.at === 'now') delete next.leaveAt
    else next.leaveAt = anchor.at
  }
  return next
}

/** The draft's places, to be given ids this turn. "here" snapshots are left out: the model names them "here". */
export const draftPlaces = (trip: TripDraft): DraftPlace[] =>
  [trip.start, ...trip.stops.map((s) => s.place), trip.destination].filter(
    (p): p is DraftPlace => typeof p === 'object' && p.placeId !== HERE,
  )

/** How the model reads a draft place: this turn's id (the draft's places got theirs at the start of the turn) and its name. */
const named = (place: DraftPlace, places: PlaceRegistry) => ({
  id: place.placeId === HERE ? HERE : (places.idOf(place.placeId) ?? places.add(place)),
  name: place.name,
})

/** The trip as the model reads it in the CONTEXT line: this turn's ids, each stop's minutes, the times, and the drive when it was checked. */
export function currentTrip(trip: TripDraft, places: PlaceRegistry, check?: Record<string, unknown>) {
  return {
    ...(trip.start && { start: trip.start === HERE ? HERE : named(trip.start, places) }),
    ...(trip.destination && { destination: named(trip.destination, places) }),
    ...(trip.stops.length && {
      stops: trip.stops.map((s) => ({
        ...named(s.place, places),
        purpose: s.purpose,
        ...(s.minutes === undefined ? { minutes: STOP_MINUTES[s.purpose], isEstimate: true } : { minutes: s.minutes }),
      })),
    }),
    ...(trip.leaveAt && { leaveAt: trip.leaveAt }),
    ...(trip.arriveBy && { arriveBy: trip.arriveBy }),
    ...(trip.vagueTime && { vagueTime: trip.vagueTime }),
    ...check,
  }
}
