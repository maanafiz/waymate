import { WifiOff } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useOnlineStatus } from "@/hooks/use-online-status"

/** Inline banner shown while the browser is offline. Renders nothing otherwise. */
export function OfflineNotice() {
  const online = useOnlineStatus()
  if (online) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <Alert className="pointer-events-auto max-w-sm">
        <WifiOff />
        <AlertTitle>You're offline</AlertTitle>
        <AlertDescription>
          Some features may not work until you're back online.
        </AlertDescription>
      </Alert>
    </div>
  )
}
