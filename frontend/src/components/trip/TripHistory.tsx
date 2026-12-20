import { useCallback, useEffect, useRef, useState } from "react"
import { History, Route, Trash2 } from "lucide-react"
import type { Trip } from "./types"
import type { TripService } from "./tripService"
import { Panel } from "@/components/panel/Panel"
import { RouteError } from "./TripStates"
import { TripDetail } from "./TripDetail"

const date = (iso: string) =>
  new Date(iso + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })

const tripTitle = (t: Trip) => `${t.from ?? "Current location"} to ${t.to}`

// MOCK thumbnail: real mini-map needs the map + backend.
function Thumb() {
  return (
    <svg viewBox="0 0 80 60" className="h-14 w-20 rounded-lg bg-map-cream" aria-hidden>
      <polyline
        points="10,48 25,40 35,44 50,28 62,30 70,12"
        fill="none"
        stroke="#d4981a"
        strokeWidth="3"
      />
      <circle cx="10" cy="48" r="3.5" fill="#0b5e48" />
      <circle cx="70" cy="12" r="3.5" fill="#e0a526" />
    </svg>
  )
}

export function TripHistory({
  service,
  onOpen,
  onClose,
}: {
  service: TripService
  onOpen?: (trip: Trip) => void
  onClose: () => void
}) {
  const [trips, setTrips] = useState<Trip[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<Trip | null>(null)
  const [undo, setUndo] = useState<Trip | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const load = useCallback(
    () => service.listTrips().then(setTrips, () => setFailed(true)),
    [service],
  )
  useEffect(() => {
    load()
  }, [load])

  async function remove(trip: Trip) {
    setSelected(null)
    await service.deleteTrip(trip.id)
    setUndo(trip)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setUndo(null), 5000)
    load()
  }

  async function restore() {
    if (!undo) return
    await service.restoreTrip(undo)
    setUndo(null)
    load()
  }

  return (
    <Panel
      icon={<History className="size-4" />}
      title={selected ? selected.name : "Trip History"}
      subtitle={selected ? "Trip details" : undefined}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4 p-4">
      {selected ? (
        <TripDetail trip={selected} onBack={() => setSelected(null)} onDelete={remove} />
      ) : failed ? (
        <RouteError
          onRetry={() => {
            setFailed(false)
            load()
          }}
        />
      ) : trips === null ? (
        <div role="status" aria-label="Loading trips" className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[4.5rem] animate-pulse rounded-2xl bg-secondary" />
          ))}
        </div>
      ) : trips.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <div className="flex size-14 items-center justify-center rounded-full border border-amber-300 bg-accent text-primary">
            <Route />
          </div>
          <p className="text-lg font-bold">No trips yet</p>
          <p className="text-sm text-muted-foreground">Completed trips will appear here.</p>
        </div>
      ) : (
        <>
          <div className="flex justify-between text-xs font-bold tracking-wider text-muted-foreground">
            <span>RECENT TRIPS</span>
            <span className="font-medium tracking-normal">
              {trips.length} {trips.length === 1 ? "trip" : "trips"}
            </span>
          </div>
          <ul className="flex flex-col gap-3">
            {trips.map((t) => (
              <li
                key={t.id}
                className="flex items-center gap-3 rounded-2xl border border-border bg-card p-2 transition hover:border-primary/40 hover:bg-accent/50 hover:shadow-md"
              >
                <button
                  className="flex flex-1 items-center gap-3 text-left"
                  onClick={() => {
                    setSelected(t)
                    onOpen?.(t)
                  }}
                  aria-label={`Open ${tripTitle(t)}`}
                >
                  <Thumb />
                  <span className="flex-1">
                    <span className="block font-bold">{tripTitle(t)}</span>
                    <span className="text-sm text-muted-foreground">
                      {date(t.date)} · {t.km} km
                    </span>
                  </span>
                </button>
                <button
                  className="flex size-11 items-center justify-center rounded-full border-2 border-red-500 bg-card text-red-600 transition hover:bg-red-50"
                  aria-label={`Delete ${tripTitle(t)}`}
                  onClick={() => remove(t)}
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {undo && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl bg-foreground px-4 py-2 text-sm text-background"
        >
          Deleted {undo.name}
          <button className="font-bold underline" onClick={restore}>
            Undo
          </button>
        </div>
      )}
    </div>
    </Panel>
  )
}
