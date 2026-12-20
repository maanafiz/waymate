import { useState } from "react"
import { atClock } from "@/lib/format"
import { routeTitle } from "./place"
import { TripCard, TripCardAction, type TripTiming } from "./TripCard"
import type { RouteResult } from "@/domain/trip"

/** The next time it is `hhmm` on the clock: a time that already passed today means tomorrow. */
function nextClock(hhmm: string, base: Date) {
  const d = atClock(base, hhmm)
  if (d.getTime() < base.getTime()) d.setDate(d.getDate() + 1)
  return d
}

export function RouteSummary({
  route,
  from,
  arriveBy,
  onStart,
}: {
  route: RouteResult
  /** Start place; null means the current location. */
  from: string | null
  /** "HH:mm". When set, the card shows the time to leave to arrive then. */
  arriveBy?: string
  onStart: () => void
}) {
  const [now] = useState(() => new Date())
  // Leave now, or leave early enough to arrive by the chosen time.
  const timing: TripTiming = arriveBy
    ? {
        kind: "scheduled",
        leaveAt: new Date(nextClock(arriveBy, now).getTime() - route.totalMinutes * 60000),
      }
    : { kind: "now" }

  return (
    <TripCard
      title={routeTitle(from, route.legs)}
      from={from}
      legs={route.legs}
      timing={timing}
      footer={<TripCardAction label="Start trip" onClick={onStart} />}
    />
  )
}
