// Saves what the person settled and checks the whole trip. Every check runs before anything changes.
import { z } from 'zod'
import { stopMinutes } from '../../../shared/schemas.js'
import { Refused } from '../refused.js'
import { readTime, timeLabel } from '../time.js'
import { planTrip } from '../trip.js'
import type { Turn } from '../turn.js'
import { defineTool } from './defineTool.js'

const placeId = z.string().min(1)
const time = z.string().trim().min(1).max(100).nullable().optional()

export const updateTrip = defineTool({
  name: 'update_trip',
  description: `Save the places they named or picked, and their times, and get the whole trip back. Send only what changes; null removes it.
Example, a 20 minute stop before the one they have, p2: {"stops":[{"placeId":"p7","minutes":20},{"placeId":"p2"}]}`,
  args: z.strictObject({
    startId: placeId.nullable().optional().describe('Id of the place they start from. Leave out, or null, when they start where they are'),
    destinationId: placeId.nullable().optional().describe('Id of the place where the trip ends, the last place they go'),
    stops: z
      .array(
        z.strictObject({
          placeId: placeId.describe('Id from search_places or CONTEXT, like "p2"'),
          minutes: stopMinutes.optional().describe('How long they stay there. Only if they said so'),
        }),
      )
      .max(8)
      .optional()
      .describe('Every stop in order. This replaces the list, so include the ones they keep'),
    leaveAt: time.describe(
      'When they want to set off. The time they said, tidied into plain English, with the day if they gave one: "3:30 pm", "tomorrow at 9 am". Do not work it out',
    ),
    arriveBy: time.describe('When they want to be at the destination. Written the same way: "5 pm", "in 45 minutes"'),
    otherWishes: z.string().trim().min(1).max(100).optional().describe('What else they want from the trip that no other field covers, like "avoid the highway" or "at the bank by 3"'),
  }),
  async run({ startId, destinationId, stops, otherWishes, ...times }, turn) {
    if (otherWishes) turn.otherWishes = true
    turn.status('Working out the trip…')
    const before = turn.trip
    const next = structuredClone(before)
    // A place the person has not chosen is left out, and the rest is still saved.
    const notChosen: string[] = []
    const pick = (id: string) => (isChosen(id, turn) ? turn.places.get(id) : void notChosen.push(id))
    if (startId !== undefined) next.start = startId === null ? undefined : (pick(startId) ?? before.start)
    if (destinationId !== undefined) next.destination = destinationId === null ? undefined : (pick(destinationId) ?? before.destination)
    if (stops) {
      next.stops = stops.flatMap((stop) => {
        const place = pick(stop.placeId)
        const kept = before.stops.find((s) => s.placeId === place?.placeId)
        return place ? [{ ...place, minutes: stop.minutes ?? kept?.minutes }] : []
      })
      if (new Set(next.stops.map((s) => s.placeId)).size < next.stops.length) throw new Refused('A stop is listed twice. List each place once.')
    }
    for (const key of ['leaveAt', 'arriveBy'] as const) {
      const said = times[key]
      if (said === undefined) continue
      // One that cannot be read may be sent again in other words. One that has passed is theirs to change.
      if (turn.mustAsk.has(key) && (said === null || !turn.unclearTimes[key])) throw new Refused(`Only the person can change ${key} now. Ask them.`)
      const moment = said === null ? turn.clock.now : readTime(said, turn.clock)
      const theirs = [turn.clock.now, Date.parse(before[key] ?? ''), ...turn.heard]
      if (moment !== null && turn.heard.length && !theirs.includes(moment)) {
        throw new Refused(`Their message says ${turn.heard.map((t) => timeLabel(t, turn.clock)).join(' and ')}. Send that.`)
      }
      if (moment === null || moment < turn.clock.now) turn.mustAsk.add(key)
      turn.unclearTimes[key] = moment === null ? said! : undefined
      // Leaving now is no time at all: a saved "now" would have passed a minute later.
      if (moment !== null) next[key] = moment === turn.clock.now ? undefined : new Date(moment).toISOString()
      // A saved time that the AI only sends back is not a new one, unless the person said it again.
      if (said !== null && moment !== null && (!next[key] || next[key] !== turn.savedTrip[key] || turn.heard.includes(moment))) turn.givenTimes.add(key)
    }
    // The latest message wins: "leave now" ends the old deadline, and a new deadline ends the old time to leave.
    if (turn.givenTimes.size === 1) next[turn.givenTimes.has('leaveAt') ? 'arriveBy' : 'leaveAt'] = undefined

    turn.trip = next
    const plan = await planTrip(turn, before, notChosen)
    if (plan.noRoad) {
      turn.trip = before
      throw new Refused('No road reaches this trip, so it was not saved. Ask for another place.')
    }
    turn.plan = plan
    return plan.view
  },
})

/** When this message's search found several places, or only far ones, the person chooses, not the AI. */
function isChosen(id: string, turn: Turn): boolean {
  const { placeId } = turn.places.get(id)
  return !turn.places.isNew(id) || [...turn.searches.values()].some((s) => s.match === 'one' && s.places.some((p) => p.placeId === placeId))
}
