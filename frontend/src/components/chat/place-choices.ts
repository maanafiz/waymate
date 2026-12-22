import type { PlaceChoice, PlaceChoiceAnswer, PlaceQuestion } from "@/domain/chat"

/** The server cuts off a longer message. */
const MAX_MESSAGE = 1000

/** What the card's label for a question is: "Start", "Destination", "Stop", or "Stop 2" when there are more. */
export function slotLabel(q: PlaceQuestion, questions: PlaceQuestion[]): string {
  if (q.slot === "start") return "Start"
  if (q.slot === "destination") return "Destination"
  const index = q.stopIndex ?? 0
  const stops = questions.filter((x) => x.slot === "stop").length
  return index === 0 && stops <= 1 ? "Stop" : `Stop ${index + 1}`
}

/**
 * What the person picked, as words for the conversation and as data for Mate.
 * An older card has no slots: the picks go as plain words only, as before.
 */
export function placeAnswer(
  questions: PlaceQuestion[],
  picks: PlaceChoice[],
): { message: string; placeChoices?: PlaceChoiceAnswer[] } {
  const words = (p: PlaceChoice) => [p.name, p.address].filter(Boolean).join(", ")
  if (questions.some((q) => !q.slot)) {
    return { message: picks.map(words).join(" · ").slice(0, MAX_MESSAGE) }
  }
  const message = questions.map((q, i) => `${slotLabel(q, questions)}: ${picks[i].name}`).join(" · ")
  const placeChoices = questions.flatMap((q, i) =>
    q.slot ? [{ slot: q.slot, ...(q.slot === "stop" && { stopIndex: q.stopIndex ?? 0 }), placeId: picks[i].placeId }] : [],
  )
  return { message: message.slice(0, MAX_MESSAGE), placeChoices }
}
