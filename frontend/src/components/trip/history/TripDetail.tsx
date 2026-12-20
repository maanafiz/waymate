import { useState } from "react"
import { Repeat } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DeleteButton } from "@/components/ui/delete-button"
import { atClock } from "@/lib/format"
import { tripTitle } from "../card/place"
import { TripCard } from "../card/TripCard"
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
        title={tripTitle(trip)}
        from={trip.from?.label ?? null}
        legs={trip.legs}
        timing={{ kind: "completed", leftAt: start }}
      />
      <Button
        size="lg"
        className="w-full rounded-xl"
        disabled={repeat === "planning"}
        onClick={repeatTrip}
      >
        <Repeat className="size-4" />{" "}
        {repeat === "planning" ? "Planning route…" : "Repeat this trip"}
      </Button>
      {repeat === "failed" && (
        <p role="alert" className="text-center type-meta text-destructive">
          Couldn't find a route for this trip. Try again.
        </p>
      )}
      <DeleteButton
        size="lg"
        label="Delete trip"
        className="w-full rounded-xl"
        aria-label={`Delete ${trip.name}`}
        onClick={() => onDelete(trip)}
      />
    </div>
  )
}
