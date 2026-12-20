import { useState } from "react"
import { TripCard } from "./TripCard"
import type { RouteResult } from "./types"

export function RouteSummary({
  route,
  from,
  now: nowProp,
  onStart,
}: {
  route: RouteResult
  /** Start place; null means the current location. */
  from: string | null
  now?: Date
  onStart: () => void
}) {
  const [fallbackNow] = useState(() => new Date())

  return (
    <TripCard
      from={from}
      legs={route.legs}
      totalKm={route.totalKm}
      departAt={nowProp ?? fallbackNow}
      status="planned"
      actionLabel="Start trip"
      onAction={onStart}
    />
  )
}
