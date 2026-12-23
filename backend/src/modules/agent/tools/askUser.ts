// ask_user: a card of real places to pick from, one question per part of the trip. Ends the turn.
import { z } from 'zod'
import { distanceM } from '../../../shared/geo.js'
import { MAX_CHOICES, MAX_QUESTIONS, MAX_STOP_INDEX, placeSlot, stopIndex, type PlaceSlot } from '../agent.schemas.js'
import { defineTool, type RunContext, type ToolOutcome } from './registry.js'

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
  })

export const askUser = (source: string) =>
  defineTool({
    name: 'ask_user',
    description:
      "Let the person choose places by tapping, all on one card. Use it whenever they must choose between places: an unclear name, or several options. Ask one question per slot. Pass, for each question, the slot (and stopIndex for a stop), a short question that names the slot, and 1 to 5 ids of places you have seen. Returns nothing now: this ends your turn. Their picks come with their next message, as CONTEXT chosenPlaces. They may reply in words instead.",
    args,
    run: async ({ questions }, ctx) => choicesCard(questions, ctx, source),
  })

/** The place choices card: one question per slot, in trip order, with each place's distance from the person. Shared with the card code adds itself. */
export function choicesCard(questions: Question[], ctx: RunContext, source: string): ToolOutcome {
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
}

/**
 * The card for choices the model left open: searches that found several places this turn, with no ask_user card and
 * no update_trip for that slot since. The model's text stays above it. Undefined when nothing is open.
 */
export function pendingChoicesCard(ctx: RunContext, source: string) {
  const open = [...ctx.pending.values()]
  if (!open.length) return undefined
  let nextStop = ctx.trip.stops.length
  const questions = open
    .map((c) => ({
      slot: c.slot,
      ...(c.slot === 'stop' && { stopIndex: nextStop++ }),
      question: `Which ${c.query}?`,
      placeIds: c.placeIds.slice(0, MAX_CHOICES),
    }))
    // A trip holds at most so many stops.
    .filter((q) => (q.stopIndex ?? 0) <= MAX_STOP_INDEX)
    .slice(0, MAX_QUESTIONS)
  const made = choicesCard(questions, ctx, source)
  return 'end' in made ? made.end : undefined
}
