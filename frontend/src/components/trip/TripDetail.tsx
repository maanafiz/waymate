import { ArrowLeft, Clock, Flag, MapPin, Navigation, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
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

        <ol className="flex flex-col gap-3 text-sm">
          <li className="flex items-center gap-3">
            <MapPin className="size-3 text-primary" />
            <span className="flex-1">{trip.from ?? "Current location"}</span>
            <span className="w-16 text-right font-semibold text-primary">
              {fmtTime(start)}
            </span>
          </li>
          {trip.legs.map((leg, i) => {
            const last = i === trip.legs.length - 1
            return (
              <li key={i} className="flex items-center gap-3">
                {last ? (
                  <Flag className="size-3 text-brand-amber" />
                ) : (
                  <span className="ml-0.5 size-2 rounded-full bg-brand-amber" />
                )}
                <span className={`flex-1 ${last ? "font-semibold" : ""}`}>
                  {leg.label}
                  <span className="block text-xs text-muted-foreground">
                    {leg.distanceKm} km · {leg.minutes} min
                  </span>
                </span>
                <span className="w-16 text-right font-semibold text-primary">
                  {fmtTime(arrivals[i])}
                </span>
              </li>
            )
          })}
        </ol>
      </div>

      <div className="flex gap-2">
        {/* MOCK: needs the map to draw a saved route. */}
        <Button className="h-11 flex-1 rounded-2xl">
          <Navigation className="size-4" /> Open on map
        </Button>
        <Button
          variant="outline"
          className="h-11 rounded-2xl"
          aria-label={`Delete ${trip.name}`}
          onClick={() => onDelete(trip)}
        >
          <Trash2 className="size-4" /> Delete
        </Button>
      </div>
    </div>
  )
}
