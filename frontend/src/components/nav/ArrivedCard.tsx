import { CircleCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { TripStats } from "@/components/shared/TripStats"
import { formatDuration } from "./tripProgress"

export interface ArrivedCardProps {
  destination: string
  km: number
  minutes: number
  /** Stops passed on the way, not counting the destination. */
  stops: number
  onDone: () => void
}

/** Shown when the last destination is reached. Closes itself after a few seconds. */
export function ArrivedCard({
  destination,
  km,
  minutes,
  stops,
  onDone,
}: ArrivedCardProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-end justify-center p-3 md:items-center md:p-4">
      <section
        role="status"
        className="pointer-events-auto flex w-full max-w-sm flex-col items-center gap-3 rounded-3xl bg-card p-6 text-center shadow-xl ring-1 ring-border"
      >
        <CircleCheck className="size-12 text-green-600" aria-hidden />
        <div>
          <h2 className="text-xl font-semibold">You've arrived</h2>
          <p className="mt-1 text-sm text-muted-foreground">{destination}</p>
        </div>
        <TripStats
          className="w-full"
          stats={[
            { label: "Distance", value: `${km} km` },
            { label: "Duration", value: formatDuration(minutes) },
            ...(stops > 0
              ? [{ label: stops === 1 ? "Stop" : "Stops", value: String(stops) }]
              : []),
          ]}
        />
        <Button className="mt-1 h-11 w-full rounded-2xl" onClick={onDone}>
          Done
        </Button>
      </section>
    </div>
  )
}
