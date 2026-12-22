import { Minus, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { MAX_STOP_MINUTES, stepStopMinutes } from "@/domain/trip"
import { formatDuration } from "@/lib/format"

/** A stop time with − and + in 5-minute steps, 0 to 4 hours. Unset shows "No time" until + is tapped. */
export function MinutesStepper({
  name,
  value,
  onChange,
}: {
  /** What the time is for, used in the buttons' labels. */
  name: string
  value: number | undefined
  onChange: (minutes: number | undefined) => void
}) {
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="icon-round"
        aria-label={`Less time at ${name}`}
        disabled={value === undefined || value === 0}
        onClick={() => onChange(stepStopMinutes(value, -1))}
      >
        <Minus />
      </Button>
      <span className="min-w-16 text-center type-body font-medium tabular-nums">
        {value === undefined ? "No time" : formatDuration(value)}
      </span>
      <Button
        type="button"
        variant="outline"
        size="icon-round"
        aria-label={`More time at ${name}`}
        disabled={value === MAX_STOP_MINUTES}
        onClick={() => onChange(stepStopMinutes(value, 1))}
      >
        <Plus />
      </Button>
    </div>
  )
}
