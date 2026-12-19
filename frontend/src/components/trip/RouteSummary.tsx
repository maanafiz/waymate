import { useState } from "react"
import { Flag } from "lucide-react"
import { Button } from "@/components/ui/button"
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
  arriveBy,
  now: nowProp,
  onChange,
  onStart,
}: {
  route: RouteResult
  arriveBy?: string
  now?: Date
  onChange: () => void
  onStart: () => void
}) {
  const [fallbackNow] = useState(() => new Date())
  const now = nowProp ?? fallbackNow
  const eta = new Date(now.getTime() + route.totalMinutes * 60000)
  // Google driving routes cannot take an arrival time, so we only compare.
  const diffMin = arriveBy
    ? Math.round((eta.getTime() - parse(arriveBy, now).getTime()) / 60000)
    : null

  const cumulative = route.legs.reduce<number[]>(
    (acc, l) => [...acc, (acc.at(-1) ?? 0) + l.minutes],
    [],
  )
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-bold tracking-wider text-brand-amber">ROUTE</p>
          <p className="text-lg font-bold">
            {route.totalKm} km · {route.totalMinutes} min
          </p>
        </div>
        <span className="flex items-center gap-1 rounded-full border border-amber-300 bg-accent px-3 py-1 text-sm font-semibold text-accent-foreground">
          <Flag className="size-4" /> {fmt(eta)}
        </span>
      </div>

      <ol className="flex flex-col gap-3 text-sm">
        {route.legs.map((leg, i) => {
          const last = i === route.legs.length - 1
          return (
            <li key={i} className="flex items-center gap-3">
              <span className="size-2.5 rounded-full bg-brand-amber" />
              <span className={`flex-1 ${last ? "font-semibold" : ""}`}>{leg.label}</span>
              <span className="text-muted-foreground">
                {leg.distanceKm} km · {leg.minutes} min
              </span>
              <span className="w-16 text-right font-semibold text-primary">
                {fmt(new Date(now.getTime() + cumulative[i] * 60000))}
              </span>
            </li>
          )
        })}
      </ol>

      {diffMin !== null && (
        <p
          role="status"
          className={`rounded-xl px-3 py-2 text-sm font-semibold ${
            diffMin <= 0 ? "bg-secondary text-primary" : "bg-red-50 text-destructive"
          }`}
        >
          {diffMin <= 0
            ? `On time: ${dur(Math.abs(diffMin))} to spare`
            : `Late by ${dur(diffMin)}. Leave ${dur(diffMin)} earlier to arrive by ${fmt(parse(arriveBy!, now))}.`}
        </p>
      )}

      <div className="flex gap-2">
        <Button className="h-11 flex-1 rounded-2xl" onClick={onStart}>Start trip</Button>
        <Button variant="outline" className="h-11 rounded-2xl" onClick={onChange}>
          Change
        </Button>
      </div>
    </div>
  )
}
