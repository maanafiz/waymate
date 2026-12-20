import { useState } from "react"
import { Repeat } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DeleteButton } from "@/components/ui/delete-button"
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

  const totalMin = trip.legs.reduce((s, l) => s + l.minutes, 0)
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

  const stats = [
    { label: "Distance", value: `${trip.km} km` },
    { label: "Duration", value: dur(totalMin) },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-bold tracking-wider text-brand-amber">
            {fmtDate(trip.date).toUpperCase()}
          </p>
          <DeleteButton aria-label={`Delete ${trip.name}`} onClick={() => onDelete(trip)} />
        </div>

        <div className="grid grid-cols-2 gap-2">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl bg-background px-2 py-2 text-center">
              <p className="text-base font-bold tabular-nums">{s.value}</p>
              <p className="text-xs text-muted-foreground">{s.label}</p>
            </div>
          ))}
        </div>

        <StepTimeline
          className="text-sm"
          currentIndex={trip.legs.length + 1}
          items={[
            {
              title: trip.from ?? "Current location",
              sub: `Left at ${fmtTime(start)}`,
            },
            ...trip.legs.map((leg, i) => ({
              title: leg.label,
              sub: `${leg.distanceKm} km · ${leg.minutes} min`,
              trailing: <b className="text-primary">{fmtTime(arrivals[i])}</b>,
            })),
          ]}
        />
      </div>

      <Button className="h-11 rounded-2xl" disabled={repeating} onClick={repeat}>
        <Repeat className="size-4" /> {repeating ? "Planning route…" : "Repeat this trip"}
      </Button>
      {repeatFailed && (
        <p role="alert" className="text-center text-sm text-destructive">
          Couldn't find a route for this trip. Try again.
        </p>
      )}
    </div>
  )
}
