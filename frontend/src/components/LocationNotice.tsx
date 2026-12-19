import { MapPinOff } from "lucide-react"
import type { LocationStatus } from "@/hooks/useCurrentLocation"

const MESSAGES: Partial<Record<LocationStatus, { title: string; body: string }>> = {
  denied: {
    title: "Location access is blocked",
    body: "To see where you are, allow location for this site in your browser's address bar or site settings, then tap the locate button again.",
  },
  unavailable: {
    title: "Can't find your location",
    body: "Your device couldn't determine its position. Check that location services are on and try again.",
  },
  error: {
    title: "Location is taking too long",
    body: "We couldn't get a fix in time. Try moving somewhere with a clearer signal.",
  },
}

/** Inline banner shown when location can't be used. Renders nothing otherwise. */
export function LocationNotice({
  status,
  onEnterAddress,
}: {
  status: LocationStatus
  /** Shown on the blocked notice so the user can still plan a trip by typing. */
  onEnterAddress?: () => void
}) {
  const message = MESSAGES[status]
  if (!message) return null
  return (
    <div
      role="alert"
      className="flex max-w-sm items-start gap-2 rounded-lg border bg-background p-3 text-sm shadow-md"
    >
      <MapPinOff className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div>
        <p className="font-medium">{message.title}</p>
        <p className="text-muted-foreground">{message.body}</p>
        {status === "denied" && onEnterAddress && (
          <button
            type="button"
            onClick={onEnterAddress}
            className="mt-2 text-sm font-semibold text-primary"
          >
            Enter an address instead
          </button>
        )}
      </div>
    </div>
  )
}
