import { Clock, Minus, Plus } from "lucide-react"

import { MAX_STOP_MINUTES, stepStopMinutes } from "@/domain/trip"

/** "15m", "1h", "1h 30m": short enough to sit beside a place name. */
function shortDuration(min: number) {
  if (min < 60) return `${min}m`
  return min % 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min / 60}h`
}

const step =
  "flex h-full w-7 items-center justify-center rounded-full text-primary hover:bg-secondary disabled:pointer-events-none disabled:opacity-30"

/** The stay time of one stop, in one small pill. A clock means no time is set. */
export function StayTimePill({
  name,
  value,
  onChange,
}: {
  /** What the time is for, used in the labels. */
  name: string
  value: number | undefined
  onChange: (minutes: number | undefined) => void
}) {
  return (
    <div
      role="group"
      aria-label={`Time at ${name}`}
      className="flex h-8 shrink-0 items-center rounded-full border border-border bg-card"
    >
      <button
        type="button"
        className={step}
        aria-label={`Less time at ${name}`}
        disabled={value === undefined || value === 0}
        onClick={() => onChange(stepStopMinutes(value, -1))}
      >
        <Minus className="size-3" />
      </button>
      <span className="flex min-w-8 justify-center type-meta font-semibold tabular-nums">
        {value === undefined ? (
          <Clock className="size-3.5 text-muted-foreground" role="img" aria-label="No time" />
        ) : (
          shortDuration(value)
        )}
      </span>
      <button
        type="button"
        className={step}
        aria-label={`More time at ${name}`}
        disabled={value === MAX_STOP_MINUTES}
        onClick={() => onChange(stepStopMinutes(value, 1))}
      >
        <Plus className="size-3" />
      </button>
    </div>
  )
}
