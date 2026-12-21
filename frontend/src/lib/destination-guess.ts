/** The same limit as a place search. */
const MAX_GUESS = 200

const GOING_TO = /\b(?:take me to|go to|drive to|navigate to)\s+(?:the\s+)?(.+)/i

// Where the place name stops. A full stop ends a sentence, except after "St." and the like.
const END = /[,;!?\n]|(?<!\b(?:st|mt|ft|dr|rd|ave))\.(?=\s|$)|\s+(?:and|then|before|by)\b/i

/**
 * The destination in a message such as "take me to the Avalon Mall, stop for fuel".
 * Without such a phrase, the whole message: the person still picks the place from a list.
 */
export function guessDestination(message: string): string {
  const named = GOING_TO.exec(message)?.[1].split(END)[0].trim()
  return (named || message.trim()).slice(0, MAX_GUESS)
}
