import type { ReactNode } from "react"
import {
  APILoadingStatus,
  APIProvider,
  Map,
  useApiLoadingStatus,
} from "@vis.gl/react-google-maps"
import { MapPinOff } from "lucide-react"

import { DEFAULT_CENTER, DEFAULT_ZOOM } from "@/lib/geo"
import { cn } from "@/lib/utils"
import { MapBadge } from "./MapBadge"
import { useMapsAuthFailure } from "./use-auth-failure"

const API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined

/**
 * The Map ID links the map to the Waymate style in Google Cloud Console.
 * Without one we fall back to Google's demo ID: default look, but markers still work.
 */
const MAP_ID = (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID as string | undefined) || "DEMO_MAP_ID"

type WaymateMapProps = {
  /** Things drawn on the map, such as <UserLocationMarker>. They can use usePanTo(). */
  children?: ReactNode
  /** Controls laid over the map (buttons, panels). They can also use usePanTo(). */
  overlay?: ReactNode
  className?: string
}

/** The full-screen Waymate map with its badge, loading and error states. */
export function WaymateMap({ children, overlay, className }: WaymateMapProps) {
  if (!API_KEY) {
    return (
      <MapShell className={className}>
        <MapMessage
          title="Map key missing"
          detail="Add VITE_GOOGLE_MAPS_API_KEY to frontend/.env, then restart the dev server."
        />
      </MapShell>
    )
  }

  return (
    <APIProvider apiKey={API_KEY}>
      <MapShell className={className}>
        <Map
          mapId={MAP_ID}
          defaultCenter={DEFAULT_CENTER}
          defaultZoom={DEFAULT_ZOOM}
          disableDefaultUI
          clickableIcons={false}
          gestureHandling="greedy"
          className="absolute inset-0"
        >
          {children}
        </Map>
        <MapStatus />
        {overlay}
      </MapShell>
    </APIProvider>
  )
}

/** Cream background (so loading doesn't flash white), plus the badge. */
function MapShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative size-full overflow-hidden bg-map-cream", className)}>
      {children}
      <MapBadge className="absolute top-4 left-4 z-30" />
    </div>
  )
}

function MapStatus() {
  const status = useApiLoadingStatus()
  const authFailed = useMapsAuthFailure()

  if (status === APILoadingStatus.FAILED) {
    return (
      <MapMessage
        title="The map couldn't load"
        detail="Check your internet connection and reload the page."
      />
    )
  }
  if (authFailed || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <MapMessage
        title="Google rejected the map key"
        detail="Check that the key is right, the Maps JavaScript API is enabled, and localhost is an allowed referrer."
      />
    )
  }
  if (status !== APILoadingStatus.LOADED) {
    return (
      <div className="absolute inset-0 flex items-center justify-center" role="status">
        <span className="animate-pulse type-body text-muted-foreground">Loading map…</span>
      </div>
    )
  }
  return null
}

function MapMessage({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-map-cream p-6" role="alert">
      <div className="max-w-sm rounded-xl border border-border bg-card p-5 text-center shadow-sm">
        <MapPinOff className="mx-auto mb-2 size-6 text-muted-foreground" aria-hidden />
        <p className="type-heading text-foreground">{title}</p>
        <p className="mt-1 type-body text-muted-foreground">{detail}</p>
      </div>
    </div>
  )
}
