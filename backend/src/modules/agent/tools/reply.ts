// reply: what Mate says, and any questions for the person, all on one card. Ends the turn.
import { z } from 'zod'
import { distanceM } from '../../../shared/geo.js'
import { MAX_CHOICES, MAX_QUESTIONS, MAX_REPLY, questionSlot, stopIndex, type QuestionSlot } from '../agent.schemas.js'
import { defineTool } from './registry.js'

const question = z.object({
  slot: questionSlot.describe('What the question is about: "start", "destination", "stop", or "time" for when they leave or must arrive'),
  stopIndex: stopIndex.optional().describe('For a stop only: its position among the stops, from 0'),
  question: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .describe('A short question that names what it asks about, e.g. "Which salon is your destination?" or "What time must you arrive?"'),
  placeIds: z
    .array(z.string())
    .min(1)
    .max(MAX_CHOICES)
    .optional()
    .describe('Place ids (p1, p2, ...) from earlier tool results or the CONTEXT for the person to tap, never made up. Leave out to let them type the answer'),
})
type Question = z.infer<typeof question>

/** Where a question goes on the card: the start, the destination, the stops in order, then the time. */
const rank = (q: Pick<Question, 'slot' | 'stopIndex'>) =>
  q.slot === 'start' ? 0 : q.slot === 'destination' ? 1 : q.slot === 'stop' ? 2 + (q.stopIndex ?? 0) : 100
const key = (slot: QuestionSlot, index: number | undefined) => (slot === 'stop' ? `stop-${index ?? 0}` : slot)

const args = z
  .object({
    text: z.string().trim().min(1).max(MAX_REPLY).describe('What you say to the person, in short plain text'),
    questions: z
      .array(question)
      .max(MAX_QUESTIONS)
      .optional()
      .describe('Questions for the person, all on one card: one per slot, one per stop'),
  })
  .superRefine(({ questions = [] }, ctx) => {
    const keys = questions.map((q) => key(q.slot, q.stopIndex))
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Ask at most one question per slot (one per stop)' })
    if (questions.some((q) => q.slot !== 'stop' && q.stopIndex !== undefined)) ctx.addIssue({ code: 'custom', message: 'stopIndex is only for a stop' })
    if (questions.some((q) => q.slot === 'time' && q.placeIds)) ctx.addIssue({ code: 'custom', message: 'A question about the time has no places' })
  })

export const reply = (source: string) =>
  defineTool({
    name: 'reply',
    endsTurn: true,
    description:
      'Say something to the person and ask them questions, all on one card. A turn ends with this or with show_trip. Pass what you say as text and, for questions, one per slot (one per stop): with placeIds the person taps one of those places; without, they type the answer, such as where they are starting or what time. Returns nothing now: this ends your turn. Their picks come with their next message, as CONTEXT chosenPlaces; what they type comes as their message. They may reply in words instead.',
    args,
    async run({ text, questions = [] }, ctx) {
      const { location } = ctx.places
      const card = []
      for (const q of [...questions].sort((a, b) => rank(a) - rank(b))) {
        const places = []
        for (const id of new Set(q.placeIds ?? [])) {
          const place = ctx.places.get(id)
          if (!place) return ctx.places.refuse(id)
          places.push({ ...place, distanceM: location ? Math.round(distanceM(location, place)) : null })
        }
        card.push({
          id: key(q.slot, q.stopIndex),
          ...(q.slot !== 'time' && { slot: q.slot }),
          ...(q.slot === 'stop' && { stopIndex: q.stopIndex ?? 0 }),
          ...(!q.placeIds && { about: q.slot }),
          question: q.question,
          places,
        })
      }
      return { reply: { text, ...(card.length ? { card: { type: 'place-choices' as const, questions: card, source } } : {}) } }
    },
  })
