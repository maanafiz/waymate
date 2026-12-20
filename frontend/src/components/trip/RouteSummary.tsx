import { useState } from "react"
import { TripCard } from "./TripCard"
import type { RouteResult } from "./types"

function parse(hhmm: string, base: Date) {
  const [h, m] = hhmm.split(":").map(Number)
  const d = new Date(base)
  d.setHours(h, m, 0, 0)
  // A time that already passed today means tomorrow.
  if (d.getTime() < base.getTime()) d.setDate(d.getDate() + 1)
  return d
}

const dur = (min: number) =>
  min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`

const fmt = (d: Date) =>
  d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })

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
  arriveBy?: string
  now?: Date
  onStart: () => void
}) {
  const [fallbackNow] = useState(() => new Date())
  const now = nowProp ?? fallbackNow
  const eta = new Date(now.getTime() + route.totalMinutes * 60000)
  // Google driving routes cannot take an arrival time, so we only compare.
  const diffMin = arriveBy
    ? Math.round((eta.getTime() - parse(arriveBy, now).getTime()) / 60000)
    : null

  return (
    <TripCard
      title={`${from ?? "Current location"} to ${route.legs.at(-1)?.label ?? ""}`}
      distanceKm={route.totalKm}
      currentIndex={-1}
      items={[
        {
          title: from ?? "Current location",
          trailing: <b className="text-primary">leave {fmt(now)}</b>,
        },
        ...route.legs.map((leg, i) => ({
          title: leg.label,
          sub: `${leg.distanceKm} km · ${leg.minutes} min`,
          trailing:
            i === route.legs.length - 1 ? (
              <b className="text-primary">arrive {fmt(eta)}</b>
            ) : undefined,
        })),
      ]}
      note={
        diffMin !== null && (
          <p
            role="status"
            className={`mt-3 rounded-xl px-3 py-2 text-xs font-semibold ${
              diffMin <= 0 ? "bg-secondary text-primary" : "bg-red-50 text-destructive"
            }`}
          >
            {diffMin <= 0
              ? `On time: ${dur(Math.abs(diffMin))} to spare`
              : `Late by ${dur(diffMin)}. Leave ${dur(diffMin)} earlier to arrive by ${fmt(parse(arriveBy!, now))}.`}
          </p>
        )
      }
      actionLabel="Start trip"
      onAction={onStart}
    />
  )
}
