import { LoaderCircle, Locate, LocateFixed } from "lucide-react"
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
  const located = status === "granted"
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className={cn(
        "size-10 rounded-full [&_svg:not([class*='size-'])]:size-5",
        located
          ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90 dark:bg-primary dark:hover:bg-primary/90"
          : "bg-card",
        className,
      )}
      onClick={onClick}
      disabled={requesting}
      aria-label="Show my location"
    >
      {requesting ? (
        <LoaderCircle className="animate-spin" />
      ) : located ? (
        <LocateFixed />
      ) : (
        <Locate />
      )}
    </Button>
  )
}
