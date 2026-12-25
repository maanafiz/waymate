// The arithmetic of a trip's times. No number comes from the AI.
import type { TripDraft } from '../../shared/tripDraft.js'
import type { ArrivalCheck } from './agent.schemas.js'
import { timeLabel, type Clock } from './time.js'

const MINUTE = 60_000

/** When the trip leaves and arrives, and how it fits a deadline. They leave when they said, or as late as the deadline allows. */
export function tripTimes(
  trip: TripDraft,
  driveMinutes: number,
  stopMinutes: number,
  { now }: Clock,
): { departAt?: string; arrival: ArrivalCheck } {
  const iso = (time: number) => new Date(time).toISOString()
  const total = (driveMinutes + stopMinutes) * MINUTE
  const said = trip.leaveAt && Date.parse(trip.leaveAt)
  const deadline = trip.arriveBy && Date.parse(trip.arriveBy)
  const leaveBy = deadline && !said ? deadline - total : undefined
  const leave = said || Math.max(now, leaveBy ?? now)
  const spare = deadline ? (deadline - total - (said || now)) / MINUTE : undefined
  return {
    ...(leave > now && { departAt: iso(leave) }),
    arrival: {
      at: iso(leave + total),
      stopMinutes,
      ...(leaveBy && { leaveBy: iso(leaveBy) }),
      ...(spare !== undefined && (spare >= 0 ? { spareMinutes: spare } : { lateMinutes: -spare })),
    },
  }
}

/** The same check as the AI reads it: times to repeat as they are, and one word on how the deadline fits. */
export function forTheAi({ at, leaveBy, spareMinutes, lateMinutes }: ArrivalCheck, clock: Clock) {
  const fits = lateMinutes ? { lateMinutes } : leaveBy ? { leaveBy: timeLabel(Date.parse(leaveBy), clock) } : { spareMinutes }
  return { arrives: timeLabel(Date.parse(at), clock), ...fits }
}
