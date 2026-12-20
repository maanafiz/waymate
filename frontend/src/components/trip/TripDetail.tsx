import { ArrowLeft, Clock, Navigation, Trash2 } from "lucide-react"
import { DeleteButton } from "@/components/ui/delete-button"
import { Button } from "@/components/ui/button"
import { StepTimeline } from "@/components/nav/StepTimeline"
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

const dur = (min: number) =>
  min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`

/** Detail body for one past trip. Rendered inside the Trip History panel. */
export function TripDetail({
  trip,
  onBack,
  onDelete,
}: {
  trip: Trip
  onBack: () => void
  onDelete: (trip: Trip) => void
}) {
  const totalMin = trip.legs.reduce((s, l) => s + l.minutes, 0)
  const [h, m] = trip.departedAt.split(":").map(Number)
  const start = new Date(trip.date + "T00:00:00")
  start.setHours(h, m, 0, 0)

  const arrivals = trip.legs.map((_, i) => {
    const min = trip.legs.slice(0, i + 1).reduce((s, l) => s + l.minutes, 0)
    return new Date(start.getTime() + min * 60000)
  })

  return (
    <div className="flex flex-col gap-4">
      <button
        onClick={onBack}
        className="flex w-fit items-center gap-1 text-sm font-semibold text-primary"
      >
        <ArrowLeft className="size-4" /> All trips
      </button>

      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
        <div>
          <p className="text-xs font-bold tracking-wider text-brand-amber">
            {fmtDate(trip.date).toUpperCase()}
          </p>
          <p className="text-lg font-bold">
            {trip.km} km · {dur(totalMin)}
          </p>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <Clock className="size-3.5" /> Left {fmtTime(start)}, arrived{" "}
            {fmtTime(arrivals.at(-1) ?? start)}
          </p>
        </div>

        <StepTimeline
          className="text-sm"
          currentIndex={trip.legs.length + 1}
          items={[
            {
              title: trip.from ?? "Current location",
              trailing: <b className="text-primary">{fmtTime(start)}</b>,
            },
            ...trip.legs.map((leg, i) => ({
              title: leg.label,
              sub: `${leg.distanceKm} km · ${leg.minutes} min`,
              trailing: <b className="text-primary">{fmtTime(arrivals[i])}</b>,
            })),
          ]}
        />
      </div>

      <div className="flex gap-2">
        {/* MOCK: needs the map to draw a saved route. */}
        <Button className="h-11 flex-1 rounded-2xl">
          <Navigation className="size-4" /> Open on map
        </Button>
        <DeleteButton size="xl" label="Delete" aria-label={`Delete ${trip.name}`} onClick={() => onDelete(trip)} />
      </div>
    </div>
  )
}
