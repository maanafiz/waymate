import type { CSSProperties, ReactNode, Ref } from "react"
import { Plus } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * One row of the Add Trip timeline: a circle, the line to the next row, and the
 * row's content. The circles match the trip card (see StepTimeline).
 */
export function TimelineRow({
  add,
  last,
  children,
  ref,
  style,
  className,
}: {
  /** The "Add stop" row: a dashed circle with a plus. */
  add?: boolean
  last?: boolean
  children: ReactNode
  /** For dragging a row. */
  ref?: Ref<HTMLDivElement>
  style?: CSSProperties
  className?: string
}) {
  return (
    <div ref={ref} style={style} className={cn("relative flex items-start gap-3 pb-2 last:pb-0", className)}>
      {!last && <span aria-hidden className="absolute top-7 -bottom-3 left-[7px] w-0.5 bg-primary/15" />}
      <span
        aria-hidden
        className={`relative mt-3 flex size-4 shrink-0 items-center justify-center rounded-full bg-background ${
          add ? "border border-dashed border-primary text-primary" : "border-2 border-primary/30"
        }`}
      >
        {add && <Plus className="size-2.5" />}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
