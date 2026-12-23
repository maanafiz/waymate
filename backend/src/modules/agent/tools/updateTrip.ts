// update_trip: records what the person settled in the conversation's trip, then checks it. Routes only once the
// start and the destination are set. All maths is in code.
import { NoRouteError } from '../../../core/errors.js'
import type { RouteProvider } from '../../../providers/routeProvider.js'
import type { TripDraft } from '../../../shared/tripDraft.js'
import { HERE } from '../placeRegistry.js'
import { STOP_MINUTES } from '../stopEstimates.js'
import { applyChanges, tripChanges } from '../tripDraft.js'
import { draftTimes, driveCheck, resolveDraft, stopTimes } from '../tripPlanning.js'
import { defineTool, type RunContext } from './registry.js'

export const updateTrip = (provider: RouteProvider) =>
  defineTool({
    name: 'update_trip',
    description:
      "Record what the person settled in the trip, then check it: the start, the destination, the stops and the times they said. Use it for each place once it is settled and for every time they say. Pass only what changes: a field you leave out is kept, null clears it, and stops replaces the whole list. It shows the person nothing and does not end your turn. Returns the trip, what is missing before show_trip, what the trip times card will ask, and the drive once the start and destination are set. If there is no driving route, it returns an error. Arrival is unknown without the person's local time.",
    status: 'Working out the trip…',
    args: tripChanges,
    async run(changes, ctx) {
      const next = applyChanges(ctx.trip, changes, ctx)
      if ('invalid' in next || 'error' in next) return next
      const before = ctx.trip
      ctx.trip = next
      // A slot it sets is settled, so its open choice is no longer one to ask about.
      if (changes.start !== undefined) ctx.pending.delete('start')
      if (changes.destination !== undefined) ctx.pending.delete('destination')
      if (changes.stops !== undefined) for (const key of ctx.pending.keys()) if (key.startsWith('stop:')) ctx.pending.delete(key)
      try {
        return { output: await checkTrip(next, ctx, provider) }
      } catch (err) {
        // A trip with no driving route is not kept. Any other failure keeps what the person said.
        if (err instanceof NoRouteError) ctx.trip = before
        throw err
      }
    },
  })

/** The trip as the model reads it: what blocks show_trip, what the trip times card will ask, and the drive once it can be routed. */
async function checkTrip(trip: TripDraft, ctx: RunContext, provider: RouteProvider) {
  const minutes = stopTimes(trip)
  const resolved = resolveDraft(trip, ctx)
  const toConfirm: string[] = []
  trip.stops.forEach((s, i) => {
    if (s.minutes === undefined) toConfirm.push(`stop ${i + 1} (${s.place.name}) has no time: the ${s.purpose} estimate of ${STOP_MINUTES[s.purpose]} min is used`)
  })
  if (trip.vagueTime) toConfirm.push(`the ${trip.vagueTime.about} time is vague ("${trip.vagueTime.said}")`)
  const { problem } = draftTimes(trip, ctx.localNow)

  const output = {
    start: trip.start === HERE ? HERE : (trip.start?.name ?? null),
    destination: trip.destination?.name ?? null,
    stops: trip.stops.map((s, i) => ({ name: s.place.name, purpose: s.purpose, minutes: minutes[i].minutes, ...(minutes[i].isEstimate && { isEstimate: true }) })),
    ...(trip.leaveAt && { leaveAt: trip.leaveAt }),
    ...(trip.arriveBy && { arriveBy: trip.arriveBy }),
    missing: 'missing' in resolved ? resolved.missing : [],
    ...(toConfirm.length && { toConfirm }),
    ...(problem && { problem }),
  }
  return 'missing' in resolved ? output : { ...output, ...(await driveCheck(trip, resolved, ctx, provider)) }
}
