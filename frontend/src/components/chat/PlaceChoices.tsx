import type { MessagePart } from "@/domain/chat"
import { Button } from "@/components/ui/button"
import { formatDistance } from "@/lib/format"

type ChoicesPart = Extract<MessagePart, { type: "place-choices" }>

/** The server cuts off a longer message. */
const MAX_MESSAGE = 1000

/** Places Mate offers to choose from. Tapping one sends it as the person's next message. */
export function PlaceChoices({
  part,
  disabled,
  onPick,
}: {
  part: ChoicesPart
  disabled: boolean
  onPick: (message: string) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="type-body">{part.question}</p>
      {part.places.map((p, i) => (
        <Button
          key={`${p.placeId}-${i}`}
          variant="outline"
          className="h-auto w-full flex-col items-start gap-0 rounded-xl px-3 py-2 text-left whitespace-normal"
          disabled={disabled}
          onClick={() => onPick([p.name, p.address].filter(Boolean).join(", ").slice(0, MAX_MESSAGE))}
        >
          <span className="type-body font-medium">{p.name}</span>
          <span className="type-meta text-muted-foreground">
            {[p.distanceM === null ? "" : formatDistance(p.distanceM), p.address].filter(Boolean).join(" · ")}
          </span>
        </Button>
      ))}
      {part.source === "google" && <p className="px-1 type-meta text-muted-foreground">Results from Google Maps</p>}
    </div>
  )
}
