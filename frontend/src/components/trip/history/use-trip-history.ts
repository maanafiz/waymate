import { useCallback, useEffect, useRef, useState } from "react"

import type { TripService } from "@/services/trip-service"
import type { Trip } from "@/domain/trip"

const PAGE = 10

export type HistoryStatus = "loading" | "error" | "ready"
export type MoreStatus = "idle" | "loading" | "failed"

/**
 * The trip list with paging: the first page, "load more", and delete / undo.
 * A failed delete or restore rejects, so the caller can tell the user.
 */
export function useTripHistory(service: TripService) {
  const [trips, setTrips] = useState<Trip[]>([])
  const [status, setStatus] = useState<HistoryStatus>("loading")
  const [more, setMore] = useState<MoreStatus>("idle")
  const [cursor, setCursor] = useState<string | null>(null)
  const busy = useRef(false)
  // Bumped on every reload so a slow, older response is ignored.
  const gen = useRef(0)

  const fetchFirstPage = useCallback(() => {
    const g = ++gen.current
    busy.current = false
    return service.listTrips({ limit: PAGE }).then(
      (p) => {
        if (g !== gen.current) return
        setTrips(p.trips)
        setCursor(p.nextCursor)
        setStatus("ready")
      },
      () => {
        if (g === gen.current) setStatus("error")
      },
    )
  }, [service])

  // Reload from the first page, keeping the current list on screen meanwhile.
  const reload = useCallback(() => {
    setMore("idle")
    return fetchFirstPage()
  }, [fetchFirstPage])

  useEffect(() => {
    fetchFirstPage()
  }, [fetchFirstPage])

  const retry = useCallback(() => {
    setStatus("loading")
    return reload()
  }, [reload])

  const loadMore = useCallback(() => {
    if (busy.current || !cursor) return
    busy.current = true
    const g = gen.current
    setMore("loading")
    service.listTrips({ cursor, limit: PAGE }).then(
      (p) => {
        if (g !== gen.current) return
        setTrips((prev) => [...prev, ...p.trips.filter((n) => !prev.some((t) => t.id === n.id))])
        setCursor(p.nextCursor)
        busy.current = false
        setMore("idle")
      },
      () => {
        if (g !== gen.current) return
        busy.current = false
        setMore("failed")
      },
    )
  }, [service, cursor])

  const remove = useCallback(
    async (trip: Trip) => {
      await service.deleteTrip(trip.id)
      // Drop it in place, so the pages already scrolled through stay on screen.
      setTrips((prev) => prev.filter((t) => t.id !== trip.id))
    },
    [service],
  )

  const restore = useCallback(
    async (trip: Trip) => {
      await service.restoreTrip(trip.id)
      // Put it back where it sorts (newest first, like the server's list).
      setTrips((prev) =>
        prev.some((t) => t.id === trip.id)
          ? prev
          : [...prev, trip].sort(
              (a, b) =>
                b.date.localeCompare(a.date) ||
                b.departedAt.localeCompare(a.departedAt) ||
                b.id.localeCompare(a.id),
            ),
      )
    },
    [service],
  )

  return { trips, status, more, hasMore: cursor !== null, loadMore, retry, remove, restore }
}
