import { useState } from "react"
import { Repeat } from "lucide-react"
import { DeleteButton } from "@/components/ui/delete-button"
import { atClock, fmtDate } from "@/lib/format"
import { TripCard, TripCardAction } from "../card/TripCard"
import type { Trip } from "@/domain/trip"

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
  const [repeat, setRepeat] = useState<"idle" | "planning" | "failed">("idle")

  const start = atClock(new Date(trip.date + "T00:00:00"), trip.departedAt)

  async function repeatTrip() {
    setRepeat("planning")
    try {
      await onRepeat(trip)
    } catch {
      setRepeat("failed")
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <TripCard
        title={trip.name}
        eyebrow={`Trip on ${fmtDate(trip.date, { weekday: true })}`}
        from={trip.from?.label ?? null}
        legs={trip.legs}
        timing={{ kind: "completed", leftAt: start }}
        footer={
          <TripCardAction
            label={repeat === "planning" ? "Planning route…" : "Repeat this trip"}
            icon={<Repeat className="size-4" />}
            disabled={repeat === "planning"}
            onClick={repeatTrip}
            error={repeat === "failed" ? "Couldn't find a route for this trip. Try again." : undefined}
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
