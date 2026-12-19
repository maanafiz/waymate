import { Circle, LoaderCircle, LocateFixed } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import type { LocationStatus } from "@/hooks/useCurrentLocation"

type Props = {
  status: LocationStatus
  /** True while the map is centered on the user's position. */
  centered?: boolean
  onClick: () => void
  className?: string
}

/** Round "locate me" button. The parent decides what a click does (request, re-center). */
export function LocateMeButton({ status, centered, onClick, className }: Props) {
  const requesting = status === "requesting"
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className={cn(
        "size-10 rounded-full bg-card [&_svg:not([class*='size-'])]:size-5",
        className,
      )}
      onClick={onClick}
      disabled={requesting}
      aria-label="Show my location"
    >
      {requesting ? (
        <LoaderCircle className="animate-spin" />
      ) : centered ? (
        <Circle className="size-4 fill-primary text-primary" />
      ) : (
        <LocateFixed />
      )}
    </Button>
  )
}
