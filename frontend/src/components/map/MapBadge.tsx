import { WaymateW } from "@/components/shared/WaymateW"
import { cn } from "@/lib/utils"

/**
 * The Waymate logo in the top-left corner of the map: a "W" drawn as a route
 * (amber start dot, hollow end stop) followed by "ay" and an amber "Mate". It is plain artwork
 * on the map: no pill, border or shadow, and not clickable.
 */
export function MapBadge({ className }: { className?: string }) {
  return (
    <div
      aria-label="Waymate"
      role="img"
      className={cn(
        "pointer-events-none flex select-none items-center gap-1 leading-none text-primary [text-shadow:0_0_6px_var(--map-cream),0_0_12px_var(--map-cream)]",
        className,
      )}
    >
      <WaymateW className="h-6 w-auto drop-shadow-[0_0_4px_var(--map-cream)] sm:h-9" />
      <span className="text-xl font-extrabold tracking-tight sm:text-[28px]">
        ay<span className="text-(--brand-amber)">Mate</span>
      </span>
    </div>
  )
}
