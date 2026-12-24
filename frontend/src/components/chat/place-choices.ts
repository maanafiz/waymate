import type { PlaceChoice, PlaceChoiceAnswer, PlaceQuestion } from "@/domain/chat"

/** The server cuts off a longer message. */
const MAX_MESSAGE = 1000

const LABELS = { start: "Start", destination: "Destination", stop: "Stop", time: "Time" }

/** The card's label for a question: "Start", or "Stop 2" when it asks about more than one stop. */
export function slotLabel(q: PlaceQuestion, questions: PlaceQuestion[]): string {
  const stops = questions.filter((x) => x.slot === "stop")
  return q.slot === "stop" && stops.length > 1 ? `Stop ${stops.indexOf(q) + 1}` : LABELS[q.slot]
}

/** What the person answered: words for the conversation, and the places they tapped as data for Mate. */
export function placeAnswer(
  questions: PlaceQuestion[],
  picks: (PlaceChoice | string)[],
): { message: string; placeChoices: PlaceChoiceAnswer[] } {
  const words = questions.map((q, i) => {
    const pick = picks[i]
    return `${slotLabel(q, questions)}: ${typeof pick === "string" ? pick : pick.name}`
  })
  const placeChoices = questions.flatMap(({ slot }, i) => {
    const pick = picks[i]
    if (slot === "time" || typeof pick === "string") return []
    const { placeId, name, address, lat, lng } = pick
    return [{ slot, place: { placeId, name, address, lat, lng } }]
  })
  return { message: words.join(" · ").slice(0, MAX_MESSAGE), placeChoices }
}
