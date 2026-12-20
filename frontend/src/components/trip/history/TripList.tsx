import type { Ref } from "react"

import { DeleteButton } from "@/components/ui/delete-button"
import { Skeleton } from "@/components/ui/skeleton"
import { tripTitle } from "../card/place"
import { fmtDate } from "@/lib/format"
import type { MoreStatus } from "./use-trip-history"
import type { Trip } from "@/domain/trip"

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
    <li className="flex items-center gap-3 rounded-2xl border border-border bg-card p-2 transition hover:border-primary/40 hover:bg-accent/50 hover:shadow-md">
      <button
        className="flex flex-1 items-center gap-3 text-left"
        onClick={() => onOpen(trip)}
        aria-label={`Open ${tripTitle(trip)}`}
      >
        <Thumb />
        <span className="flex-1">
          <span className="block font-bold">{tripTitle(trip)}</span>
          <span className="text-sm text-muted-foreground">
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
            <Skeleton className="h-[4.5rem] rounded-2xl bg-secondary" />
          </li>
        ))}
      {more === "failed" && (
        <li className="flex items-center justify-center gap-2 py-2 text-sm text-muted-foreground">
          Couldn't load more.
          <button className="font-bold text-primary underline" onClick={onLoadMore}>
            Retry
          </button>
        </li>
      )}
      {hasMore && <li ref={sentinelRef} aria-hidden className="h-px" />}
    </ul>
  )
}
