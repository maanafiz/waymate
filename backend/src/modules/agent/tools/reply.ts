// What Mate says, with any questions on one card. Ends the turn, unless something is still open.
import { z } from 'zod'
import { distanceM } from '../../../shared/geo.js'
import type { DraftPlace } from '../../../shared/tripDraft.js'
import { MAX_CHOICES, MAX_QUESTIONS, MAX_REPLY, questionSlot, type QuestionSlot } from '../agent.schemas.js'
import { Refused } from '../refused.js'
import { isInTrip, type Turn } from '../turn.js'
import { defineTool } from './defineTool.js'

export const reply = defineTool({
  name: 'reply',
  description: `Answer the person. This ends your turn.
Example: {"text":"Two bakeries are on your way.","questions":[{"slot":"stop","question":"Which bakery?","placeIds":["p4","p5"]}]}`,
  args: z.strictObject({
    text: z.string().trim().min(1).max(MAX_REPLY).describe('What you say'),
    questions: z
      .array(
        z.strictObject({
          slot: questionSlot,
          question: z.string().trim().min(1).max(300).describe('Short, and names what it asks about'),
          placeIds: z.array(z.string()).min(1).max(MAX_CHOICES).optional().describe('Places to tap. Leave out to let them type'),
        }),
      )
      .max(MAX_QUESTIONS)
      .default([])
      .describe('One for each thing you need'),
  }),
  async run({ text, questions }, turn) {
    const card = questions.map(({ slot, question, placeIds = [] }) => ({ slot, question, places: placeIds.map((id) => offer(id, slot, turn)) }))

    const open = stillOpen(turn, card)
    // Sent back once only, so this can never keep an answer from the person.
    if (open.length && !turn.sentBack) {
      turn.sentBack = true
      throw new Refused(`Not sent yet. Still open: ${open.join('; ')}. Ask about it, or save it.`)
    }
    // Told once and still not asked: code asks.
    for (const { slot, question } of turn.plan?.needs ?? []) {
      if (!card.some((q) => q.slot === slot)) card.push({ slot, question, places: [] })
    }
    const order = questionSlot.options
    card.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot))
    turn.answer = { text, ...(card.length && { questions: { type: 'place-choices', questions: card, source: turn.maps.source } }) }
  },
})

/** A place to tap. One this message found for another part of the trip does not belong under this question. */
function offer(id: string, slot: QuestionSlot, turn: Turn) {
  const place = turn.places.get(id)
  const foundFor: QuestionSlot[] = [...turn.searches.values()].filter((s) => s.places.some((p) => p.placeId === place.placeId)).map((s) => s.slot)
  if (foundFor.length && !foundFor.includes(slot)) {
    throw new Refused(`"${id}" was found for the ${foundFor[0]}, not the ${slot}. Offer only places found for this question.`)
  }
  return { ...place, distanceM: turn.location ? Math.round(distanceM(turn.location, place)) : null }
}

/** What the person would be left waiting for: a need or a choice no question covers, or a place they tapped that was not saved. */
function stillOpen({ plan, searches, picked, trip }: Turn, card: { slot: QuestionSlot; places: DraftPlace[] }[]): string[] {
  const needs = (plan?.needs ?? []).filter((need) => !card.some((q) => q.slot === need.slot))
  const offered = card.flatMap((q) => q.places.map((p) => p.placeId))
  const choices = [...searches.values()].filter(
    (s) => (s.match === 'several' || s.match === 'far') && !s.places.some((p) => offered.includes(p.placeId) || isInTrip(p, trip)),
  )
  const unsaved = picked.filter((p) => !isInTrip(p.place, trip))
  return [
    ...needs.map((need) => need.text),
    ...choices.map((s) => `a choice for "${s.query}" (${s.places.length} matches)`),
    ...unsaved.map((p) => `"${p.place.name}", which they picked, is not saved`),
  ]
}
