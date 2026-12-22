// ask_user: shows the person a few real places to pick from, and ends the turn.
import { z } from 'zod'
import { distanceM } from '../../../shared/geo.js'
import { MAX_CHOICES } from '../agent.schemas.js'
import { defineTool } from './registry.js'

export const askUser = (source: string) =>
  defineTool({
    name: 'ask_user',
    description:
      'Ask the person which place they mean, showing 1 to 5 found places as choices they tap. Use it when more than one place could be meant, for any slot; not for times (use ask_trip_times). ' +
      'Pass the ids of places you have seen and a short question that names the slot. ' +
      'This ends your turn and returns nothing now: their choice comes as their next message (the place\'s name and address), with the place in the CONTEXT knownPlaces. ' +
      'Do not assume they pick one: they may answer in words instead.',
    args: z.object({
      question: z.string().trim().min(1).max(300).describe('A short question that names the slot, e.g. "Which salon is your destination?"'),
      placeIds: z
        .array(z.string())
        .min(1)
        .max(MAX_CHOICES)
        .describe('Place ids (p1, p2, ...) from earlier tool results or the CONTEXT. Never made up'),
    }),
    async run({ question, placeIds }, ctx) {
      const chosen = []
      for (const id of new Set(placeIds)) {
        const place = ctx.places.get(id)
        if (!place) return ctx.places.refuse(id)
        const { location } = ctx.places
        chosen.push({ ...place, distanceM: location ? Math.round(distanceM(location, place)) : null })
      }
      return { end: { type: 'place-choices', question, places: chosen, source } }
    },
  })
