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
      <svg
        viewBox="0 0 56 46"
        className="h-6 w-auto drop-shadow-[0_0_4px_var(--map-cream)] sm:h-9"
        fill="none"
        aria-hidden
      >
        <path
          d="M6 6 L18 40 L30 12 L42 40 L50 6"
          stroke="currentColor"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="6" cy="6" r="6" fill="var(--brand-amber)" />
        <circle cx="50" cy="6" r="4" fill="var(--map-cream)" stroke="currentColor" strokeWidth="3" />
      </svg>
      <span className="text-xl font-extrabold tracking-tight sm:text-[28px]">
        ay<span className="text-(--brand-amber)">Mate</span>
      </span>
    </div>
  )
}
