import { useState } from "react"
import { ChevronRight, Clock, Crosshair, MapPin, Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { TripRequest } from "./types"

const field =
  "flex h-14 items-center gap-3 rounded-2xl border border-border bg-card px-4 text-base"

export function AddTripForm({
  onSubmit,
  disabled,
}: {
  onSubmit: (req: TripRequest) => void
  disabled?: boolean
}) {
  const [to, setTo] = useState("")
  const [stops, setStops] = useState<string[]>([])
  const [arriveBy, setArriveBy] = useState("")

  const canSubmit = to.trim().length > 0 && stops.every((s) => s.trim()) && !disabled

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        if (!canSubmit) return
        onSubmit({
          from: null,
          to: to.trim(),
          stops: stops.map((s) => s.trim()),
          arriveBy: arriveBy || undefined,
        })
      }}
    >
      <label className="flex flex-col gap-2 text-sm font-semibold">
        From
        {/* MOCK: real GPS arrives with feature/location */}
        <div className={`${field} font-normal text-base`}>
          <Crosshair className="size-4 text-primary" />
          <span className="flex-1">Current location</span>
          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-bold text-primary">
            GPS
          </span>
        </div>
      </label>

      <label className="flex flex-col gap-2 text-sm font-semibold">
        To
        <div className={field}>
          <MapPin className="size-4 text-primary" />
          <input
            className="flex-1 bg-transparent text-base font-normal outline-none placeholder:text-muted-foreground"
            placeholder="Enter destination"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      </label>

      {stops.map((stop, i) => (
        <div key={i} className={field}>
          <MapPin className="size-4 text-brand-amber" />
          <input
            className="flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            placeholder={`Stop ${i + 1}`}
            aria-label={`Stop ${i + 1}`}
            value={stop}
            onChange={(e) => setStops(stops.map((s, j) => (j === i ? e.target.value : s)))}
          />
          <button
            type="button"
            aria-label={`Remove stop ${i + 1}`}
            onClick={() => setStops(stops.filter((_, j) => j !== i))}
          >
            <X className="size-4" />
          </button>
        </div>
      ))}

      <button
        type="button"
        onClick={() => setStops([...stops, ""])}
        className="flex h-14 items-center gap-3 rounded-2xl border-2 border-dashed border-amber-200 bg-accent px-4 text-sm font-semibold text-primary"
      >
        <Plus className="size-4" /> Add stop
      </button>

      <label className="flex flex-col gap-2 text-sm font-semibold">
        Arrive by
        <div className={`${field} relative`}>
          <Clock className="size-4 text-primary" />
          <input
            type="time"
            className="flex-1 bg-transparent text-base font-normal outline-none [&::-webkit-calendar-picker-indicator]:hidden"
            value={arriveBy}
            onChange={(e) => setArriveBy(e.target.value)}
          />
          <ChevronRight className="size-4" />
        </div>
      </label>

      <Button type="submit" size="lg" className="mt-2 h-14 rounded-2xl text-base" disabled={!canSubmit}>
        Find route
      </Button>
    </form>
  )
}
