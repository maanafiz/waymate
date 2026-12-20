import { cn } from "@/lib/utils"

export interface TripStat {
  label: string
  value: string
}

/** Row of small stat tiles (distance, duration...). One look for every trip screen. */
export function TripStats({
  stats,
  className,
}: {
  stats: TripStat[]
  className?: string
}) {
  return (
    <div
      className={cn("grid gap-2", className)}
      style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}
    >
      {stats.map((s) => (
        <div key={s.label} className="rounded-xl bg-background px-2 py-2 text-center">
          <p className="text-base font-bold tabular-nums">{s.value}</p>
          <p className="text-xs text-muted-foreground">{s.label}</p>
        </div>
      ))}
    </div>
  )
}
