// What the person still has to choose or type, read from the state of the trip. The app shows it under Mate's words.
import { distanceM } from '../../shared/geo.js'
import { MAX_CHOICES, MAX_QUESTIONS, questionSlot, type ReplyPart } from './agent.schemas.js'
import { missing } from './trip.js'
import { isInTrip, type Turn } from './turn.js'

const title = (text: string) => text[0].toUpperCase() + text.slice(1)

/** `planning` is false for a message like "hello": nothing to type until there is a trip to plan. */
export function openQuestions(turn: Turn, planning: boolean): Extract<ReplyPart, { type: 'place-choices' }> | undefined {
  const { trip, searches, location, maps } = turn
  // Found, but none of them is in the trip.
  const open = [...searches.values()].filter(({ places }) => places.length && !places.some((p) => isInTrip(p, trip)))
  const toTap = open.map(({ slot, query, places }) => {
    // How far it is from where the trip starts. A start still to choose is measured from the person.
    const from = slot === 'start' ? location : (trip.start ?? location)
    return {
      slot,
      label: title(query),
      places: places.slice(0, MAX_CHOICES).map((p) => ({ ...p, distanceM: from ? Math.round(distanceM(from, p)) : null })),
    }
  })
  const toType = (planning ? missing(turn) : [])
    .filter(({ slot }) => !toTap.some((q) => q.slot === slot))
    .map(({ slot }) => ({ slot, label: title(slot), places: [] }))
  const order = questionSlot.options
  const questions = [...toTap, ...toType].sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot)).slice(0, MAX_QUESTIONS)
  return questions.length ? { type: 'place-choices', questions, source: maps.source } : undefined
}
