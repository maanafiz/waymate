import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export interface TimelineItem {
  title: ReactNode
  /** Small muted line under the title. */
  sub?: ReactNode
  /** Right-aligned text (distance, time...). */
  trailing?: ReactNode
}

/**
 * Vertical stop/step timeline. Items before `currentIndex` are done (filled
 * circle), the item at `currentIndex` is current (ring). Pass `currentIndex`
 * >= items.length for a finished trip: every circle is filled.
 */
export function StepTimeline({
  items,
  currentIndex,
  className,
}: {
  items: TimelineItem[]
  currentIndex: number
  className?: string
}) {
  return (
    <ol className={cn("type-body", className)}>
      {items.map((s, i) => {
        const done = i < currentIndex
        const current = i === currentIndex
        const last = i === items.length - 1
        return (
          <li
            key={i}
            aria-current={current ? "step" : undefined}
            className="relative flex items-start gap-3 pb-3 last:pb-0"
          >
            {!last && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-[18px] -bottom-0.5 left-[7px] w-0.5",
                  done ? "bg-primary/35" : "bg-primary/15"
                )}
              />
            )}
            <span
              aria-hidden
              className={cn(
                "relative mt-0.5 size-4 shrink-0 rounded-full border-2",
                done
                  ? "border-primary/35 bg-primary/35"
                  : "border-primary/30 bg-background",
                current &&
                  "border-primary ring-2 ring-primary/15 ring-offset-2 ring-offset-background"
              )}
            />
            <span
              className={cn(
                "flex min-w-0 flex-1 items-center justify-between gap-3",
                done && "text-muted-foreground",
                current && "font-semibold"
              )}
            >
              <span className="min-w-0 truncate">
                {s.title}
                {s.sub && (
                  <span className="block type-meta text-muted-foreground">
                    {s.sub}
                  </span>
                )}
              </span>
              {s.trailing && (
                <span className="shrink-0 type-meta text-muted-foreground tabular-nums">
                  {s.trailing}
                </span>
              )}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
