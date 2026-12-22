import { useState } from "react"

import type { MessagePart, PlaceChoice, PlaceChoiceAnswer } from "@/domain/chat"
import { Button } from "@/components/ui/button"
import { formatDistance } from "@/lib/format"
import { placeAnswer, slotLabel } from "./place-choices"

type ChoicesPart = Extract<MessagePart, { type: "place-choices" }>

/**
 * Places Mate offers to choose from: one question at a time, in the order Mate sent them.
 * Tapping a place moves on; the last tap sends every pick with the next message.
 */
export function PlaceChoices({
  part,
  disabled,
  onPick,
  onOther,
}: {
  part: ChoicesPart
  disabled: boolean
  onPick: (message: string, placeChoices?: PlaceChoiceAnswer[]) => void
  /** They want none of these: take them to where they can type. */
  onOther: () => void
}) {
  const { questions } = part
  const [picks, setPicks] = useState<PlaceChoice[]>([])
  const [sent, setSent] = useState(false)
  const [other, setOther] = useState(false)
  const step = Math.min(picks.length, questions.length - 1)
  const q = questions[step]
  const several = questions.length > 1

  function pick(place: PlaceChoice) {
    const next = [...picks.slice(0, step), place]
    if (next.length < questions.length) {
      setPicks(next)
      return
    }
    setPicks(next)
    setSent(true)
    const { message, placeChoices } = placeAnswer(questions, next)
    onPick(message, placeChoices)
  }

  return (
    <div className="flex flex-col gap-2">
      {several && (
        <p className="px-1 type-meta text-muted-foreground">
          {q.slot ? `${slotLabel(q, questions)} · ` : ""}
          {step + 1} of {questions.length}
        </p>
      )}
      <p className="type-body">{q.question}</p>
      {q.places.map((p, i) => (
        <Button
          key={`${q.id}-${p.placeId}-${i}`}
          variant="outline"
          aria-pressed={sent && picks[step]?.placeId === p.placeId}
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
            <Button type="button" variant="ghost" disabled={disabled} onClick={() => setPicks(picks.slice(0, step - 1))}>
              Back
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            onClick={() => {
              setOther(true)
              onOther()
            }}
          >
            Something else
          </Button>
        </div>
      )}
      {other && !sent && <p className="px-1 type-meta text-muted-foreground">Type what you mean below.</p>}
      {part.source === "google" && <p className="px-1 type-meta text-muted-foreground">Results from Google Maps</p>}
    </div>
  )
}
