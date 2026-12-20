import { useState } from "react"
import { Repeat } from "lucide-react"
import { DeleteButton } from "@/components/ui/delete-button"
import { TripCard } from "./TripCard"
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

  const [h, m] = trip.departedAt.split(":").map(Number)
  const start = new Date(trip.date + "T00:00:00")
  start.setHours(h, m, 0, 0)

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
        from={trip.from}
        legs={trip.legs}
        totalKm={trip.km}
        departAt={start}
        status="completed"
        eyebrow={fmtDate(trip.date)}
        hideTitle
        actionLabel={repeating ? "Planning route…" : "Repeat this trip"}
        actionIcon={<Repeat className="size-4" />}
        actionDisabled={repeating}
        onAction={repeat}
        actionError={repeatFailed ? "Couldn't find a route for this trip. Try again." : undefined}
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
