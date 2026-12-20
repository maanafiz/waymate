import { MapPinOff } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import type { LocationStatus } from "@/hooks/use-current-location"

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
    <Alert className="max-w-sm">
      <MapPinOff />
      <AlertTitle>{message.title}</AlertTitle>
      <AlertDescription>{message.body}</AlertDescription>
      {status === "denied" && onEnterAddress && (
        <button
          type="button"
          onClick={onEnterAddress}
          className="col-start-2 mt-2 justify-self-start type-body font-semibold text-primary"
        >
          Enter an address instead
        </button>
      )}
    </Alert>
  )
}
