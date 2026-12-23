import { useState, type FormEvent } from "react"

import type { MessagePart, PlaceChoice, PlaceChoiceAnswer } from "@/domain/chat"
import { Button } from "@/components/ui/button"
import { formatDistance } from "@/lib/format"
import { placeAnswer, slotLabel } from "./place-choices"

type ChoicesPart = Extract<MessagePart, { type: "place-choices" }>

/** Keeps several typed answers within one message. */
const MAX_TYPED = 100

const isPicked = (pick: PlaceChoice | string | undefined, place: PlaceChoice) =>
  typeof pick === "object" && pick.placeId === place.placeId

/**
 * Places Mate offers to choose from: one question at a time, in the order Mate sent them.
 * Tapping a place, or typing an answer, moves on; the last one sends every answer with the next message.
 */
export function PlaceChoices({
  part,
  disabled,
  onPick,
}: {
  part: ChoicesPart
  disabled: boolean
  onPick: (message: string, placeChoices?: PlaceChoiceAnswer[]) => void
}) {
  const { questions } = part
  const [picks, setPicks] = useState<(PlaceChoice | string)[]>([])
  const [sent, setSent] = useState(false)
  // What they are typing instead of picking; null while the box is closed.
  const [typed, setTyped] = useState<string | null>(null)
  const step = Math.min(picks.length, questions.length - 1)
  const q = questions[step]
  const several = questions.length > 1
  // A question to type keeps its box open.
  const typing = q.about ? (typed ?? "") : typed

  function pick(place: PlaceChoice | string) {
    const next = [...picks.slice(0, step), place]
    setTyped(null)
    if (next.length < questions.length) {
      setPicks(next)
      return
    }
    setPicks(next)
    setSent(true)
    const { message, placeChoices } = placeAnswer(questions, next)
    onPick(message, placeChoices)
  }

  function done(e: FormEvent) {
    e.preventDefault()
    const words = typed?.trim()
    if (words && !disabled) pick(words)
  }

  return (
    <div className="flex flex-col gap-2">
      {several && (
        <p className="px-1 type-meta text-muted-foreground">
          {q.slot || q.about ? `${slotLabel(q, questions)} · ` : ""}
          {step + 1} of {questions.length}
        </p>
      )}
      <p className="type-body">{q.question}</p>
      {q.places.map((p, i) => (
        <Button
          key={`${q.id}-${p.placeId}-${i}`}
          variant="outline"
          aria-pressed={sent && isPicked(picks[step], p)}
          className="h-auto w-full flex-col items-start gap-0 rounded-xl px-3 py-2 text-left whitespace-normal"
          disabled={disabled || sent}
          onClick={() => pick(p)}
        >
          <span className="type-body font-medium">{p.name}</span>
          <span className="type-meta text-muted-foreground">
            {[p.distanceM === null ? "" : formatDistance(p.distanceM), p.address].filter(Boolean).join(" · ")}
          </span>
        </Button>
      ))}
      {!sent && (
        <div className="flex gap-2">
          {step > 0 && (
            <Button type="button" variant="ghost" disabled={disabled} onClick={() => {
                setTyped(null)
                setPicks(picks.slice(0, step - 1))
              }}
            >
              Back
            </Button>
          )}
          {typing === null ? (
            <Button type="button" variant="ghost" disabled={disabled} onClick={() => setTyped("")}>
              Something else
            </Button>
          ) : (
            <form onSubmit={done} className="flex min-w-0 flex-1 items-center gap-2">
              <input
                autoFocus={!q.about || step > 0}
                value={typing}
                onChange={(e) => setTyped(e.target.value)}
                maxLength={MAX_TYPED}
                placeholder={q.about === "time" ? "Type the time…" : "Type the place…"}
                aria-label={q.about ? q.question : "Something else"}
                className="h-8 min-w-0 flex-1 rounded-lg bg-background px-3 type-input ring-1 ring-border outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <Button type="submit" disabled={disabled || !typing.trim()}>
                Done
              </Button>
            </form>
          )}
        </div>
      )}
      {part.source === "google" && <p className="px-1 type-meta text-muted-foreground">Results from Google Maps</p>}
    </div>
  )
}
