import { Circle, LocateFixed } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { LocationStatus } from "@/hooks/use-current-location"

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
        <Spinner />
      ) : centered ? (
        <Circle className="size-4 fill-primary text-primary" />
      ) : (
        <LocateFixed />
      )}
    </Button>
  )
}
