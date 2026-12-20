import { useState } from "react"
import { TripCard } from "./TripCard"
import type { RouteResult } from "./types"

/** The next time it is `hhmm` on the clock: a time that already passed today means tomorrow. */
function parse(hhmm: string, base: Date) {
  const [h, m] = hhmm.split(":").map(Number)
  const d = new Date(base)
  d.setHours(h, m, 0, 0)
  if (d.getTime() < base.getTime()) d.setDate(d.getDate() + 1)
  return d
}

export function RouteSummary({
  route,
  from,
  arriveBy,
  now: nowProp,
  onStart,
}: {
  route: RouteResult
  /** Start place; null means the current location. */
  from: string | null
  /** "HH:mm". When set, the card shows the time to leave to arrive then. */
  arriveBy?: string
  now?: Date
  onStart: () => void
}) {
  const [fallbackNow] = useState(() => new Date())
  const now = nowProp ?? fallbackNow
  // Leave now, or leave early enough to arrive by the chosen time.
  const departAt = arriveBy
    ? new Date(parse(arriveBy, now).getTime() - route.totalMinutes * 60000)
    : now

  return (
    <TripCard
      from={from}
      legs={route.legs}
      totalKm={route.totalKm}
      departAt={departAt}
      status="planned"
      actionLabel="Start trip"
      onAction={onStart}
    />
  )
}
