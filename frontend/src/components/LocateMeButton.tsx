import { LoaderCircle, LocateFixed } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import type { LocationStatus } from "@/hooks/useCurrentLocation"

type Props = {
  status: LocationStatus
  onClick: () => void
  className?: string
}

/** Round "locate me" button. The parent decides what a click does (request, re-center). */
export function LocateMeButton({ status, onClick, className }: Props) {
  const requesting = status === "requesting"
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className={cn(
        "size-11 rounded-full bg-card [&_svg:not([class*='size-'])]:size-[22px]",
        className,
      )}
      onClick={onClick}
      disabled={requesting}
      aria-label="Show my location"
    >
      {requesting ? (
        <LoaderCircle className="animate-spin" />
      ) : (
        <LocateFixed
          className={status === "granted" ? "text-primary" : undefined}
        />
      )}
    </Button>
  )
}
