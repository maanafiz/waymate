// What compute_route and propose_trip share: ids to a trip, the route for it, and whether it arrives in time.
import { z } from 'zod'
import type { ComputedRoute, RouteProvider } from '../../providers/routeProvider.js'
import { hhmm, tripRequestSchema, type TripRequest } from '../../shared/schemas.js'
import type { ArrivalCheck, KnownPlace } from './agent.schemas.js'
import { localIso, minutesUntil } from './localTime.js'
import { STOP_MINUTES, stopKind } from './tools/estimateStopDuration.js'
import type { RunContext } from './tools/registry.js'

export const tripArgs = z.object({
  from: z.string().describe('Where the trip starts: "here" for where the person is now, or a place id (p1, p2, ...) from an earlier tool result or the CONTEXT'),
  stops: z
    .array(
      z.object({
        id: z.string().describe('A place id (p1, p2, ...) from an earlier tool result or the CONTEXT. Never made up'),
        kind: stopKind.default('other').describe('What the stop is for'),
        minutes: z.number().int().min(0).max(240).optional().describe('Only if the person said how long they will stop'),
      }),
    )
    .max(8)
    .default([])
    .describe('Stops on the way, in order'),
  to: z.string().describe('The destination: a place id (p1, p2, ...) from an earlier tool result or the CONTEXT. If it has no id yet, call geocode_place first'),
  arriveBy: hhmm.optional().describe('24-hour HH:mm, if the person has to be there by then'),
})

export const TIME_PASSED =
  'That arrive-by time is not within the next 12 hours, so it has passed or is too far ahead. Tell the person and ask which time they mean.'

/** The trip behind the ids, or what was wrong with them. */
export function resolveTrip({ from, stops, to, arriveBy }: z.infer<typeof tripArgs>, ctx: RunContext) {
  const unknown = (id: string) => ctx.places.refuse(id)
  const start = ctx.places.start(from)
  if (!start) return from === 'here' ? { invalid: "The person's location is not available. Ask where they start." } : unknown(from)
  const points: KnownPlace[] = []
  for (const id of [...stops.map((s) => s.id), to]) {
    const place = ctx.places.get(id)
    if (!place) return unknown(id)
    points.push(place)
  }
  const destination: KnownPlace = points.at(-1)!
  const toPoint = (p: KnownPlace) => ({ label: p.name, lat: p.lat, lng: p.lng })
  const request: TripRequest = tripRequestSchema.parse({
    from: start,
    stops: points.slice(0, -1).map(toPoint),
    to: toPoint(destination),
    arriveBy,
  })
  return {
    request,
    destination,
    stops: stops.map((s, i) => ({ name: points[i].name, minutes: s.minutes ?? STOP_MINUTES[s.kind], isEstimate: s.minutes === undefined })),
  }
}

/** The route for a trip, asked for once per turn however often the tools need it. */
export async function findRoute(
  provider: RouteProvider,
  { arriveBy, ...request }: TripRequest,
  destination: KnownPlace,
  ctx: RunContext,
): Promise<ComputedRoute> {
  const key = JSON.stringify(request)
  let route = ctx.routes.get(key)
  if (!route) {
    ctx.spend()
    route = await provider.computeRoute(request, ctx.signal)
    ctx.routes.set(key, route)
  }
  ctx.routed(destination)
  return route
}

/** Arrival when leaving now. Null when the person's local time is unknown. */
export function checkArrival(
  arriveBy: string | undefined,
  totalMinutes: number,
  stopMinutes: number,
  localNow: RunContext['localNow'],
): ArrivalCheck | null {
  if (!localNow) return null
  const { at, offset } = localNow
  // From the start of the minute, so the arrival time and the minutes to spare agree.
  const start = Math.floor(at.getTime() / 60_000) * 60_000
  const check: ArrivalCheck = { at: localIso(new Date(start + totalMinutes * 60_000), offset), stopMinutes }
  const available = arriveBy ? minutesUntil(arriveBy, at, offset) : null
  if (available !== null) {
    const spare = available - totalMinutes
    if (spare >= 0) check.spareMinutes = spare
    else check.lateMinutes = -spare
  }
  return check
}
