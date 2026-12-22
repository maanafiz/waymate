// ask_user: a card of real places to pick from, one question per part of the trip. Ends the turn.
import { z } from 'zod'
import { distanceM } from '../../../shared/geo.js'
import { MAX_CHOICES, MAX_QUESTIONS, placeSlot, stopIndex, type PlaceSlot } from '../agent.schemas.js'
import { defineTool } from './registry.js'

const question = z.object({
  slot: placeSlot.describe('Which part of the trip the place is for: "start", "destination" or "stop"'),
  stopIndex: stopIndex.optional().describe('For a stop only: its position among the stops, from 0'),
  question: z.string().trim().min(1).max(300).describe('A short question that names the slot, e.g. "Which salon is your destination?"'),
  placeIds: z
    .array(z.string())
    .min(1)
    .max(MAX_CHOICES)
    .describe('Place ids (p1, p2, ...) from earlier tool results or the CONTEXT. Never made up'),
})
type Question = z.infer<typeof question>

/** Where a question goes on the card: the start, the destination, then the stops in order. */
const rank = (q: Pick<Question, 'slot' | 'stopIndex'>) => (q.slot === 'start' ? 0 : q.slot === 'destination' ? 1 : 2 + (q.stopIndex ?? 0))
const key = (slot: PlaceSlot, index: number | undefined) => (slot === 'stop' ? `stop-${index ?? 0}` : slot)

const args = z
  .object({
    questions: z
      .array(question)
      .min(1)
      .max(MAX_QUESTIONS)
      .describe('One question per place to choose: every one you can ask now'),
  })
  .superRefine(({ questions }, ctx) => {
    const keys = questions.map((q) => key(q.slot, q.stopIndex))
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Ask at most one question per slot (one per stop)' })
    if (questions.some((q) => q.slot !== 'stop' && q.stopIndex !== undefined)) ctx.addIssue({ code: 'custom', message: 'stopIndex is only for a stop' })
    // Stop choices are searched along the route to the destination, so they cannot be offered before it is settled.
    if (questions.some((q) => q.slot === 'destination') && questions.some((q) => q.slot === 'stop')) {
      ctx.addIssue({ code: 'custom', message: 'Ask the destination first; ask about stops in the next turn' })
    }
  })

export const askUser = (source: string) =>
  defineTool({
    name: 'ask_user',
    description:
      'Let the person choose places by tapping, on one card. Use it whenever they must choose between places: a name that could mean more than one place, or several options for a stop. ' +
      'Ask about every place you can ask about now, together, one question per slot; they are shown in slot order (start, destination, stops). ' +
      'Ask about stops only once the destination is settled: not on the same card as a destination question. Never list places in your text for them to choose from. Not for times (use ask_trip_times). ' +
      'Pass, for each question, the slot (and stopIndex for a stop), a short question naming it, and 1 to 5 ids of places you have seen. ' +
      'This ends your turn and returns nothing now: their picks come with their next message, in the CONTEXT as chosenPlaces (slot and id), with the places in knownPlaces. ' +
      'Do not assume they pick: they may answer in words instead.',
    args,
    async run({ questions }, ctx) {
      const { location } = ctx.places
      const card = []
      for (const q of [...questions].sort((a, b) => rank(a) - rank(b))) {
        const places = []
        for (const id of new Set(q.placeIds)) {
          const place = ctx.places.get(id)
          if (!place) return ctx.places.refuse(id)
          places.push({ ...place, distanceM: location ? Math.round(distanceM(location, place)) : null })
        }
        card.push({
          id: key(q.slot, q.stopIndex),
          slot: q.slot,
          ...(q.slot === 'stop' && { stopIndex: q.stopIndex ?? 0 }),
          question: q.question,
          places,
        })
      }
      return { end: { type: 'place-choices', questions: card, source } }
    },
  })
