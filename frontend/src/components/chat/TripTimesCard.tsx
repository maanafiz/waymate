import { useState } from "react"

import type { ConfirmedTimes, MessagePart } from "@/domain/chat"
import { Button } from "@/components/ui/button"
import { MinutesStepper } from "@/components/shared/MinutesStepper"
import { TimePicker } from "@/components/trip/add/TimePicker"
import { settled, timesMessage } from "./trip-times"

type TimesPart = Extract<MessagePart, { type: "trip-times" }>
type Anchor = TimesPart["anchor"]

/**
 * The times a trip still needs: how long at each stop, and when it leaves or must arrive.
 * Filled in with what Mate knows; Confirm times sends them with the next message.
 */
export function TripTimesCard({
  part,
  disabled,
  onConfirm,
}: {
  part: TimesPart
  disabled: boolean
  onConfirm: (message: string, times: ConfirmedTimes) => void
}) {
  const [minutes, setMinutes] = useState(() => part.stops.map((s) => s.minutes))
  const [anchor, setAnchor] = useState<Anchor>(part.anchor)
  const ready = settled(anchor)

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-background p-3 ring-1 ring-border">
      {part.stops.map((stop, i) => (
        <div key={`${stop.placeId}-${i}`} className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate font-medium">{stop.name}</span>
          <MinutesStepper
            name={stop.name}
            value={minutes[i]}
            onChange={(m) => setMinutes((all) => all.map((x, j) => (j === i ? (m ?? 0) : x)))}
          />
        </div>
      ))}

      {anchor.type === "leave" ? (
        <div className="flex items-center gap-2">
          <span className="font-medium">Leave</span>
          <Button
            type="button"
            variant={anchor.at === "now" ? "default" : "outline"}
            aria-pressed={anchor.at === "now"}
            onClick={() => setAnchor({ type: "leave", at: "now" })}
          >
            Now
          </Button>
          <TimePicker
            label="Leave at"
            className="h-9 flex-1 rounded-xl px-3 ring-1 ring-border"
            value={anchor.at === null || anchor.at === "now" ? "" : anchor.at}
            onChange={(v) => setAnchor({ type: "leave", at: v || "now" })}
          />
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="font-medium">Arrive by</span>
          <TimePicker
            label="Arrive by"
            className="h-9 flex-1 rounded-xl px-3 ring-1 ring-border"
            value={anchor.time ?? ""}
            onChange={(v) => setAnchor({ type: "arriveBy", time: v || null })}
          />
        </div>
      )}

      <Button
        size="lg"
        className="w-full rounded-xl"
        disabled={disabled || !ready}
        onClick={() => {
          if (!ready) return
          onConfirm(timesMessage(part.stops, minutes, ready), {
            stops: part.stops.map((s, i) => ({ placeId: s.placeId, minutes: minutes[i] })),
            anchor: ready,
          })
        }}
      >
        Confirm times
      </Button>
    </div>
  )
}
