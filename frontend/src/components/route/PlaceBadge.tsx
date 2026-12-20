import { CoffeeIcon, FlagIcon, FuelIcon, MapPinIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export type PlaceKind = "start" | "stop" | "destination"

/** Guesses what kind of stop this is from its name. Falls back to a plain pin. */
function StopIcon({ label }: { label: string }) {
  const className = "size-3.5"
  if (/fuel|gas|petro|esso|irving|shell/i.test(label))
    return <FuelIcon className={className} />
  if (/coffee|cafe|café|tim hortons|starbucks/i.test(label))
    return <CoffeeIcon className={className} />
  return <MapPinIcon className={className} />
}

type PlaceBadgeProps = {
  kind: PlaceKind
  /** The place's name; used to pick a stop's icon. */
  label?: string
  className?: string
}

/**
 * The one visual language for a route's places, shared by the map and the
 * cards: a hollow ring for the start, an amber badge with a category icon for
 * each stop, and a solid green flag for the destination.
 */
export function PlaceBadge({ kind, label = "", className }: PlaceBadgeProps) {
  if (kind === "start") {
    return (
      <span
        aria-hidden
        className={cn(
          "block size-4 shrink-0 rounded-full border-[3px] border-primary bg-card shadow-sm",
          className,
        )}
      />
    )
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full border-2 border-card text-white shadow-md",
        kind === "destination" ? "bg-primary" : "bg-brand-amber",
        className,
      )}
    >
      {kind === "destination" ? (
        <FlagIcon className="size-3.5" />
      ) : (
        <StopIcon label={label} />
      )}
    </span>
  )
}
