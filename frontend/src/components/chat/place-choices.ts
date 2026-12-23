import type { PlaceChoice, PlaceChoiceAnswer, PlaceQuestion } from "@/domain/chat"

/** The server cuts off a longer message. */
const MAX_MESSAGE = 1000

/** What the card's label for a question is: "Start", "Destination", "Stop", "Stop 2" when there are more, or "Time". */
export function slotLabel(q: PlaceQuestion, questions: PlaceQuestion[]): string {
  if (q.about === "time") return "Time"
  if (q.slot === "start") return "Start"
  if (q.slot === "destination") return "Destination"
  const index = q.stopIndex ?? 0
  const stops = questions.filter((x) => x.slot === "stop").length
  return index === 0 && stops <= 1 ? "Stop" : `Stop ${index + 1}`
}

/**
 * What the person picked, as words for the conversation and as data for Mate.
 * A pick is a place, or what they typed instead: typed words go in the message only, labelled when the question asked to type.
 * An older card has no slots: the picks go as plain words only, as before.
 */
export function placeAnswer(
  questions: PlaceQuestion[],
  picks: (PlaceChoice | string)[],
): { message: string; placeChoices?: PlaceChoiceAnswer[] } {
  const words = (p: PlaceChoice | string) => (typeof p === "string" ? p : [p.name, p.address].filter(Boolean).join(", "))
  const name = (p: PlaceChoice | string) => (typeof p === "string" ? p : p.name)
  // One question answered in their own words needs no label.
  const [only] = picks
  if (questions.length === 1 && typeof only === "string" && !questions[0].about) return { message: only.slice(0, MAX_MESSAGE) }
  if (questions.some((q) => !q.slot && !q.about)) {
    return { message: picks.map(words).join(" · ").slice(0, MAX_MESSAGE) }
  }
  const message = questions.map((q, i) => `${slotLabel(q, questions)}: ${name(picks[i])}`).join(" · ")
  const placeChoices = questions.flatMap((q, i) => {
    const pick = picks[i]
    if (!q.slot || typeof pick === "string") return []
    return [{ slot: q.slot, ...(q.slot === "stop" && { stopIndex: q.stopIndex ?? 0 }), placeId: pick.placeId }]
  })
  return { message: message.slice(0, MAX_MESSAGE), placeChoices }
}
