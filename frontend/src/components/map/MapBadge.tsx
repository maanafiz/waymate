import { Compass } from "lucide-react"

import { cn } from "@/lib/utils"

/** The cream "Waymate" pill that sits in the top-left corner of the map. */
export function MapBadge({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "pointer-events-none inline-flex items-center gap-1.5 rounded-full border border-border bg-card/95 py-1 pr-3 pl-1 text-sm font-semibold text-primary shadow-sm backdrop-blur",
        className,
      )}
    >
      <span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <Compass className="size-3.5" aria-hidden />
      </span>
      Waymate
    </div>
  )
}
