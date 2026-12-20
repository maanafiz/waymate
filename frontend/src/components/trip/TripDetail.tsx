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

const fmtTime = (d: Date) =>
  d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })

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

  const arrivals = trip.legs.map((_, i) => {
    const min = trip.legs.slice(0, i + 1).reduce((s, l) => s + l.minutes, 0)
    return new Date(start.getTime() + min * 60000)
  })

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
    <TripCard
      eyebrow={fmtDate(trip.date)}
      title={`${trip.from ?? "Current location"} to ${trip.to}`}
      distanceKm={trip.km}
      currentIndex={trip.legs.length + 1}
      items={[
        {
          title: trip.from ?? "Current location",
          trailing: <b className="text-primary">left {fmtTime(start)}</b>,
        },
        ...trip.legs.map((leg, i) => ({
          title: leg.label,
          sub: `${leg.distanceKm} km · ${leg.minutes} min`,
          trailing:
            i === trip.legs.length - 1 ? (
              <b className="text-primary">arrived {fmtTime(arrivals[i])}</b>
            ) : undefined,
        })),
      ]}
      headerExtra={
        <DeleteButton
          size="icon-round"
          aria-label={`Delete ${trip.name}`}
          onClick={() => onDelete(trip)}
        />
      }
      actionLabel={repeating ? "Planning route…" : "Repeat this trip"}
      actionIcon={<Repeat className="size-4" />}
      actionDisabled={repeating}
      onAction={repeat}
      actionError={repeatFailed ? "Couldn't find a route for this trip. Try again." : undefined}
    />
  )
}
