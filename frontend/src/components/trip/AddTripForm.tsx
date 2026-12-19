import { useRef, useState } from "react"
import { ChevronDown, ChevronRight, ChevronUp, Clock, LocateFixed, MapPin, Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PlaceInput, type PlaceValue } from "./PlaceInput"
import { usePlaces } from "./use-places"
import type { TripRequest } from "./types"

const field =
  "flex h-14 items-center gap-3 rounded-2xl border border-border bg-card px-4 text-base"

interface StopItem extends PlaceValue {
  id: number
}

const moveBtn =
  "flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary disabled:pointer-events-none disabled:opacity-30"

export function AddTripForm({
  onSubmit,
  disabled,
  gpsBlocked,
  focusFrom,
}: {
  onSubmit: (req: TripRequest) => void
  disabled?: boolean
  /** Location is denied or unavailable, so From must be typed. */
  gpsBlocked?: boolean
  /** Start with From open for typing and focused (e.g. from the location banner). */
  focusFrom?: boolean
}) {
  const places = usePlaces()
  const [from, setFrom] = useState<PlaceValue>({ text: "" })
  // GPS is the default. Tapping From switches to a typed address; "Use current location" switches back.
  const [typedFrom, setTypedFrom] = useState(!!focusFrom)
  const [focusNow, setFocusNow] = useState(!!focusFrom)
  const useGps = !typedFrom && !gpsBlocked
  const [to, setTo] = useState<PlaceValue>({ text: "" })
  const [tried, setTried] = useState(false)
  const [stops, setStops] = useState<StopItem[]>([])
  const nextId = useRef(0)
  function move(i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= stops.length) return
    const next = [...stops]
    ;[next[i], next[j]] = [next[j], next[i]]
    setStops(next)
  }
  const [arriveBy, setArriveBy] = useState("")
  const arriveRef = useRef<HTMLInputElement>(null)

  // With live suggestions a place counts only when picked from the list; the app never guesses.
  // If suggestions are unavailable, typed text is accepted so the app stays usable.
  const needsPick = places.status === "ready"
  const ok = (p: PlaceValue) => p.text.trim().length > 0 && (!needsPick || !!p.placeId)
  const canSubmit = (useGps || ok(from)) && ok(to) && stops.every(ok) && !disabled
  const pickError = (p: PlaceValue) =>
    tried && p.text.trim() && !ok(p) ? "Choose a place from the list" : undefined

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        setTried(true)
        if (!canSubmit) return
        onSubmit({
          from: useGps ? null : from.text.trim(),
          to: to.text.trim(),
          stops: stops.map((s) => s.text.trim()),
          arriveBy: arriveBy || undefined,
        })
      }}
    >
      <div className="flex flex-col gap-2 text-sm font-semibold">
        <span>From</span>
        {useGps ? (
          <button
            type="button"
            aria-label="From: current location. Tap to type an address"
            className={`${field} w-full text-left font-normal`}
            onClick={() => {
              setFocusNow(true)
              setTypedFrom(true)
            }}
          >
            <LocateFixed className="size-4 text-primary" />
            <span className="flex-1">Current location</span>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-bold text-primary">
              GPS
            </span>
          </button>
        ) : (
          <>
            <PlaceInput
              className={field}
              inputClassName="flex-1 bg-transparent text-base font-normal outline-none placeholder:text-muted-foreground"
              icon={<LocateFixed className="size-4 text-primary" />}
              placeholder="Enter starting address"
              ariaLabel="From"
              places={places}
              value={from}
              onChange={setFrom}
              error={pickError(from)}
              autoFocus={focusNow}
            />
            {!gpsBlocked && (
              <button
                type="button"
                className="self-start px-1 text-xs font-semibold text-primary"
                onClick={() => {
                  setTypedFrom(false)
                  setFrom({ text: "" })
                }}
              >
                Use current location
              </button>
            )}
          </>
        )}
      </div>

      <div className="flex flex-col gap-2 text-sm font-semibold">
        <span>To</span>
        <PlaceInput
          className={field}
          inputClassName="flex-1 bg-transparent text-base font-normal outline-none placeholder:text-muted-foreground"
          icon={<MapPin className="size-4 text-primary" />}
          placeholder="Enter destination"
          ariaLabel="To"
          places={places}
          value={to}
          onChange={setTo}
          error={pickError(to)}
        />
      </div>

      {stops.map((stop, i) => (
        <PlaceInput
          key={stop.id}
          className={field}
          inputClassName="flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          icon={<MapPin className="size-4 text-brand-amber" />}
          placeholder={`Stop ${i + 1}`}
          ariaLabel={`Stop ${i + 1}`}
          places={places}
          value={stop}
          onChange={(v) => setStops(stops.map((s) => (s.id === stop.id ? { ...s, ...v, placeId: v.placeId } : s)))}
          error={pickError(stop)}
          trailing={
            <>
              {stops.length > 1 && (
                <div className="flex flex-col">
                  {([-1, 1] as const).map((dir) => {
                    const edge = dir === -1 ? i === 0 : i === stops.length - 1
                    return (
                      <button
                        key={dir}
                        type="button"
                        className={moveBtn}
                        disabled={edge}
                        onClick={() => move(i, dir)}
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
            </>
          }
        />
      ))}

      <button
        type="button"
        onClick={() => setStops([...stops, { id: nextId.current++, text: "" }])}
        className="flex h-14 items-center gap-3 rounded-2xl border-2 border-dashed border-amber-200 bg-accent px-4 text-sm font-semibold text-primary"
      >
        <Plus className="size-4" /> Add stop
      </button>

      <label className="flex flex-col gap-2 text-sm font-semibold">
        Arrive by
        <div
          className={`${field} relative cursor-pointer`}
          onClick={() => {
            try {
              arriveRef.current?.showPicker()
            } catch {
              arriveRef.current?.focus() // picker already open or unsupported: typing still works
            }
          }}
        >
          <Clock className="size-4 text-primary" />
          <input
            ref={arriveRef}
            type="time"
            aria-label="Arrive by"
            className="flex-1 bg-transparent text-base font-normal outline-none [&::-webkit-calendar-picker-indicator]:hidden"
            value={arriveBy}
            onChange={(e) => setArriveBy(e.target.value)}
          />
          {arriveBy ? (
            <button
              type="button"
              aria-label="Clear arrive by time"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setArriveBy("")
              }}
            >
              <X className="size-4" />
            </button>
          ) : (
            <ChevronRight className="size-4" />
          )}
        </div>
      </label>

      <Button type="submit" size="lg" className="mt-2 h-14 rounded-2xl text-base" disabled={!canSubmit}>
        Find route
      </Button>
    </form>
  )
}
