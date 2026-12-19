import { WifiOff } from "lucide-react"
import { useOnlineStatus } from "@/hooks/useOnlineStatus"

/** Inline banner shown while the browser is offline. Renders nothing otherwise. */
export function OfflineNotice() {
  const online = useOnlineStatus()
  if (online) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <div
        role="alert"
        className="pointer-events-auto flex max-w-sm items-start gap-2 rounded-lg border bg-background p-3 text-sm shadow-md"
      >
        <WifiOff className="mt-0.5 size-4 shrink-0 text-destructive" />
        <div>
          <p className="font-medium">You're offline</p>
          <p className="text-muted-foreground">
            Some features may not work until you're back online.
          </p>
        </div>
      </div>
    </div>
  )
}
