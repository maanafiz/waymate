import { useState } from "react"
import { Repeat } from "lucide-react"
import { DeleteButton } from "@/components/ui/delete-button"
import { atClock } from "./time"
import { TripCard, TripCardAction } from "./TripCard"
import type { Trip } from "./types"

const fmtDate = (iso: string) =>
  new Date(iso + "T12:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  })

/** Detail body for one past trip. Rendered inside the Trip History panel. */
export function TripDetail({
  trip,
  onDelete,
  onRepeat,
}: {
  trip: Trip
  onDelete: (trip: Trip) => void
  /** Plans the same trip again and starts it. Rejects if no route can be found. */
  onRepeat: (trip: Trip) => Promise<void>
}) {
  const [repeating, setRepeating] = useState(false)
  const [repeatFailed, setRepeatFailed] = useState(false)

  const start = atClock(new Date(trip.date + "T00:00:00"), trip.departedAt)

  async function repeat() {
    setRepeating(true)
    setRepeatFailed(false)
    try {
      await onRepeat(trip)
    } catch {
      setRepeatFailed(true)
      setRepeating(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <TripCard
        title={trip.name}
        eyebrow={`Trip on ${fmtDate(trip.date)}`}
        from={trip.from}
        legs={trip.legs}
        timing={{ kind: "completed", leftAt: start }}
        footer={
          <TripCardAction
            label={repeating ? "Planning route…" : "Repeat this trip"}
            icon={<Repeat className="size-4" />}
            disabled={repeating}
            onClick={repeat}
            error={repeatFailed ? "Couldn't find a route for this trip. Try again." : undefined}
          />
        }
      />
      <DeleteButton
        size="xl"
        label="Delete trip"
        className="w-full"
        aria-label={`Delete ${trip.name}`}
        onClick={() => onDelete(trip)}
      />
    </div>
  )
}
