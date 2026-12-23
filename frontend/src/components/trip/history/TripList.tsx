import type { Ref } from "react"

import { DeleteButton } from "@/components/ui/delete-button"
import { Skeleton } from "@/components/ui/skeleton"
import { tripTitle } from "../card/place"
import { fmtDate } from "@/lib/format"
import type { MoreStatus } from "./use-trip-history"
import type { Trip } from "@/domain/trip"

const W = 80
const H = 60
const PAD = 8

/** The route's own shape, scaled to fit the box. Trips without one keep a plain placeholder line. */
function Thumb({ shape }: { shape?: Trip["thumb"] }) {
  let points = "10,48 25,40 35,44 50,28 62,30 70,12"
  let start = { x: 10, y: 48 }
  let end = { x: 70, y: 12 }
  if (shape && shape.length >= 2) {
    // Longitude degrees are shorter than latitude degrees away from the equator.
    const k = Math.cos((shape[0].lat * Math.PI) / 180)
    const xy = shape.map((p) => ({ x: p.lng * k, y: -p.lat }))
    const xs = xy.map((p) => p.x)
    const ys = xy.map((p) => p.y)
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1
    const scale = Math.min(W - 2 * PAD, H - 2 * PAD) / span
    const offX = (W - (Math.max(...xs) - minX) * scale) / 2
    const offY = (H - (Math.max(...ys) - minY) * scale) / 2
    const pts = xy.map((p) => ({ x: offX + (p.x - minX) * scale, y: offY + (p.y - minY) * scale }))
    points = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")
    start = pts[0]
    end = pts[pts.length - 1]
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-14 w-20 shrink-0 rounded-lg bg-map-cream" aria-hidden>
      <polyline points={points} fill="none" stroke="#d4981a" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={start.x} cy={start.y} r="3.5" fill="#0b5e48" />
      <circle cx={end.x} cy={end.y} r="3.5" fill="#e0a526" />
    </svg>
  )
}

function TripListItem({
  trip,
  onOpen,
  onDelete,
}: {
  trip: Trip
  onOpen: (trip: Trip) => void
  onDelete: (trip: Trip) => void
}) {
  return (
    <li className="flex h-20 items-center gap-2 rounded-2xl border border-border bg-card p-2 transition hover:border-primary/40 hover:bg-accent/50 hover:shadow-md">
      <button
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
        onClick={() => onOpen(trip)}
        aria-label={`Open ${tripTitle(trip)}`}
      >
        <Thumb shape={trip.thumb} />
        {/* At most two title lines, so every card is the same height. */}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 type-heading">{tripTitle(trip)}</span>
          <span className="block truncate type-meta text-muted-foreground">
            {fmtDate(trip.date)} · {trip.km} km
          </span>
        </span>
      </button>
      <DeleteButton aria-label={`Delete ${tripTitle(trip)}`} onClick={() => onDelete(trip)} />
    </li>
  )
}

/** The scrolling list of past trips, with its "load more" footer. */
export function TripList({
  trips,
  more,
  hasMore,
  sentinelRef,
  onOpen,
  onDelete,
  onLoadMore,
}: {
  trips: Trip[]
  more: MoreStatus
  hasMore: boolean
  /** Attached to the last row; scrolling it into view loads the next page. */
  sentinelRef: Ref<HTMLLIElement>
  onOpen: (trip: Trip) => void
  onDelete: (trip: Trip) => void
  onLoadMore: () => void
}) {
  return (
    <ul className="flex flex-col gap-3">
      {trips.map((t) => (
        <TripListItem key={t.id} trip={t} onOpen={onOpen} onDelete={onDelete} />
      ))}
      {more === "loading" &&
        [0, 1].map((i) => (
          <li key={i} role="status" aria-label="Loading more trips">
            <Skeleton className="h-20 rounded-2xl bg-secondary" />
          </li>
        ))}
      {more === "failed" && (
        <li className="flex items-center justify-center gap-2 py-2 type-body text-muted-foreground">
          Couldn't load more.
          <button className="font-semibold text-primary underline" onClick={onLoadMore}>
            Retry
          </button>
        </li>
      )}
      {hasMore && <li ref={sentinelRef} aria-hidden className="h-px" />}
    </ul>
  )
}
