import { useCallback, useEffect, useRef, useState } from "react"
import { History, Route } from "lucide-react"
import type { Trip } from "./types"
import type { TripService } from "./tripService"
import { DeleteButton } from "@/components/ui/delete-button"
import { Panel } from "@/components/panel/Panel"
import { RouteError } from "./TripStates"
import { TripDetail } from "./TripDetail"

const date = (iso: string) =>
  new Date(iso + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })

const PAGE = 10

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
  onSelect,
  onRepeat,
  onClose,
}: {
  service: TripService
  /** Called when a trip is opened (the trip) or left (null). */
  onSelect?: (trip: Trip | null) => void
  /** Plan the same trip again and start it. */
  onRepeat: (trip: Trip) => Promise<void>
  onClose: () => void
}) {
  const [trips, setTrips] = useState<Trip[] | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreFailed, setMoreFailed] = useState(false)
  const [failed, setFailed] = useState(false)
  const sentinel = useRef<HTMLLIElement | null>(null)
  const busy = useRef(false)
  const gen = useRef(0)
  const [selected, setSelectedState] = useState<Trip | null>(null)
  const setSelected = (t: Trip | null) => {
    setSelectedState(t)
    onSelect?.(t)
  }
  const [undo, setUndo] = useState<Trip | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const fetchFirstPage = useCallback(() => {
    const g = ++gen.current
    busy.current = false
    return service.listTrips({ limit: PAGE }).then(
      (p) => {
        if (g !== gen.current) return
        setTrips(p.trips)
        setCursor(p.nextCursor)
      },
      () => g === gen.current && setFailed(true),
    )
  }, [service])

  // Reload from the first page (after delete/undo, retry).
  const load = useCallback(() => {
    setLoadingMore(false)
    setMoreFailed(false)
    return fetchFirstPage()
  }, [fetchFirstPage])

  const loadMore = useCallback(() => {
    if (busy.current || !cursor) return
    busy.current = true
    const g = gen.current
    setLoadingMore(true)
    setMoreFailed(false)
    service.listTrips({ cursor, limit: PAGE }).then(
      (p) => {
        if (g !== gen.current) return
        setTrips((prev) => [...(prev ?? []), ...p.trips])
        setCursor(p.nextCursor)
        busy.current = false
        setLoadingMore(false)
      },
      () => {
        if (g !== gen.current) return
        busy.current = false
        setLoadingMore(false)
        setMoreFailed(true)
      },
    )
  }, [service, cursor])
  useEffect(() => {
    fetchFirstPage()
  }, [fetchFirstPage])

  const hasList = !selected && trips !== null && trips.length > 0
  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasList || moreFailed) return
    const io = new IntersectionObserver(
      (e) => e[0].isIntersecting && loadMore(),
      { rootMargin: "200px" },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasList, moreFailed, loadMore, trips])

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
      title={selected ? tripTitle(selected) : "Trip History"}
      onClose={onClose}
      onBack={selected ? () => setSelected(null) : undefined}
      backLabel="Back to all trips"
      footer={
        undo && (
          <div
            role="status"
            className="flex items-center justify-between rounded-xl bg-foreground px-4 py-2 text-sm text-background"
          >
            Deleted {undo.name}
            <button className="font-bold underline" onClick={restore}>
              Undo
            </button>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-4 p-4">
      {selected ? (
        <TripDetail trip={selected} onDelete={remove} onRepeat={onRepeat} />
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
                <DeleteButton aria-label={`Delete ${tripTitle(t)}`} onClick={() => remove(t)} />
              </li>
            ))}
            {loadingMore &&
              [0, 1].map((i) => (
                <li
                  key={`sk${i}`}
                  role="status"
                  aria-label="Loading more trips"
                  className="h-[4.5rem] animate-pulse rounded-2xl bg-secondary"
                />
              ))}
            {moreFailed && (
              <li className="flex items-center justify-center gap-2 py-2 text-sm text-muted-foreground">
                Couldn't load more.
                <button className="font-bold text-primary underline" onClick={loadMore}>
                  Retry
                </button>
              </li>
            )}
            {cursor && <li ref={sentinel} aria-hidden className="h-px" />}
          </ul>
        </>
      )}
    </div>
    </Panel>
  )
}
