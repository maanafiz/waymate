// ask_user: shows the person a few real places to pick from, and ends the turn.
import { z } from 'zod'
import { distanceM } from '../../../shared/geo.js'
import { MAX_CHOICES } from '../agent.schemas.js'
import { defineTool } from './registry.js'

export const askUser = (source: string) =>
  defineTool({
    name: 'ask_user',
    description:
      'Ask the person which place they mean, showing up to 5 places as choices. Use it when more than one place could be meant. This ends your turn.',
    args: z.object({
      question: z.string().trim().min(1).max(300),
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
