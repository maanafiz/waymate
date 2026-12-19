import { useEffect, useRef, useState } from "react"
import { ChevronDown, ChevronRight, ChevronUp, Clock, Crosshair, MapPin, Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { TripRequest } from "./types"

const field =
  "flex h-14 items-center gap-3 rounded-2xl border border-border bg-card px-4 text-base"

interface StopItem {
  id: number
  text: string
}

const moveBtn =
  "flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary disabled:pointer-events-none disabled:opacity-30"

export function AddTripForm({
  onSubmit,
  disabled,
}: {
  onSubmit: (req: TripRequest) => void
  disabled?: boolean
}) {
  const [to, setTo] = useState("")
  const [stops, setStops] = useState<StopItem[]>([])
  const nextId = useRef(0)
  const btnRefs = useRef(new Map<string, HTMLButtonElement>())
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const [announce, setAnnounce] = useState("")

  // Keep focus on the button that was pressed after the row moves.
  useEffect(() => {
    if (focusKey) btnRefs.current.get(focusKey)?.focus()
  }, [focusKey, stops])

  function move(i: number, dir: -1 | 1, key?: string) {
    const j = i + dir
    if (j < 0 || j >= stops.length) return
    const next = [...stops]
    ;[next[i], next[j]] = [next[j], next[i]]
    setStops(next)
    setFocusKey(key ?? null)
    setAnnounce(`Stop ${i + 1} moved to position ${j + 1} of ${stops.length}`)
  }
  const [arriveBy, setArriveBy] = useState("")

  const canSubmit = to.trim().length > 0 && stops.every((s) => s.text.trim()) && !disabled

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        if (!canSubmit) return
        onSubmit({
          from: null,
          to: to.trim(),
          stops: stops.map((s) => s.text.trim()),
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
        <div key={stop.id} className={field}>
          <MapPin className="size-4 text-brand-amber" />
          <input
            className="flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            placeholder={`Stop ${i + 1}`}
            aria-label={`Stop ${i + 1}`}
            value={stop.text}
            onChange={(e) =>
              setStops(stops.map((s) => (s.id === stop.id ? { ...s, text: e.target.value } : s)))
            }
            onKeyDown={(e) => {
              if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                e.preventDefault()
                move(i, e.key === "ArrowUp" ? -1 : 1)
              }
            }}
          />
          {stops.length > 1 && (
            <div className="flex flex-col">
              {([-1, 1] as const).map((dir) => {
                const key = `${stop.id}:${dir}`
                const edge = dir === -1 ? i === 0 : i === stops.length - 1
                return (
                  <button
                    key={dir}
                    type="button"
                    ref={(el) => {
                      if (el) btnRefs.current.set(key, el)
                      else btnRefs.current.delete(key)
                    }}
                    className={moveBtn}
                    aria-label={`Move stop ${i + 1} ${dir === -1 ? "up" : "down"}`}
                    disabled={edge}
                    onClick={() => move(i, dir, key)}
                  >
                    {dir === -1 ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                  </button>
                )
              })}
            </div>
          )}
          <button
            type="button"
            aria-label={`Remove stop ${i + 1}`}
            onClick={() => setStops(stops.filter((s) => s.id !== stop.id))}
          >
            <X className="size-4" />
          </button>
        </div>
      ))}

      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>

      <button
        type="button"
        onClick={() => setStops([...stops, { id: nextId.current++, text: "" }])}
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
