import type { PlaceChoice, PlaceChoiceAnswer, PlaceQuestion } from "@/domain/chat"

/** The longest message the server takes. */
export const MAX_MESSAGE = 1000

/** What the person answered: words for the conversation, and the places they tapped as data for Mate. */
export function placeAnswer(
  questions: PlaceQuestion[],
  picks: (PlaceChoice | string)[],
): { message: string; placeChoices: PlaceChoiceAnswer[] } {
  const words = picks.map((pick, i) => `${questions[i].label}: ${typeof pick === "string" ? pick : pick.name}`)
  const placeChoices = questions.flatMap(({ slot }, i) => {
    const pick = picks[i]
    if (slot === "time" || typeof pick === "string") return []
    const { placeId, name, address, lat, lng } = pick
    return [{ slot, place: { placeId, name, address, lat, lng } }]
  })
  return { message: words.join(" · ").slice(0, MAX_MESSAGE), placeChoices }
}
