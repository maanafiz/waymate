import { useState } from "react"
import { SparklesIcon, XIcon } from "lucide-react"

import { MateChat } from "@/components/chat/MateChat"
import { LocationControls } from "@/components/LocationControls"
import { MapControls } from "@/components/MapControls"
import { ZoomButtons } from "@/components/ZoomButtons"
import { RouteLayer, UserLocationMarker, WaymateMap } from "@/components/map"
import { Button } from "@/components/ui/button"
import { useCurrentLocation } from "@/hooks/useCurrentLocation"
import type { Route } from "@/lib/route"
import { AddTripPanel, TripHistory, mockTripService } from "@/components/trip"

type View = "chat" | "add" | "history" | null

function App() {
  // One panel at a time, as in the design.
  const [view, setView] = useState<View>(null)
  const close = () => setView(null)
  const location = useCurrentLocation()
  // The route Mate last suggested. It stays on the map until replaced or cleared.
  const [route, setRoute] = useState<Route | null>(null)
  // Keep the route clear of the chat panel (right side on desktop, bottom sheet on mobile).
  const desktop = window.matchMedia("(min-width: 768px)").matches
  const routePadding = desktop
    ? { top: 80, right: 420, bottom: 80, left: 80 }
    : { top: 80, right: 40, bottom: Math.round(window.innerHeight * 0.55), left: 40 }

  return (
    <main className="h-svh w-full">
      <WaymateMap
        overlay={
          <>
            <ZoomButtons />
            <LocationControls {...location} hidden={view !== null}>
              <Button
                className="h-11 rounded-full px-4 shadow-lg"
                onClick={() => setView("chat")}
              >
                <SparklesIcon /> Ask Mate
              </Button>
            </LocationControls>
            {route && (
              <Button
                variant="outline"
                className="absolute top-4 left-1/2 z-10 h-9 -translate-x-1/2 rounded-full bg-card px-3 shadow-lg"
                onClick={() => setRoute(null)}
              >
                <XIcon /> Clear route
              </Button>
            )}
            <MapControls
              hidden={view !== null && view !== "chat"}
              onHistory={() => setView("history")}
              onAddTrip={() => setView("add")}
            />
          </>
        }
      >
        {route && <RouteLayer route={route} padding={routePadding} />}
        {location.position && (
          <UserLocationMarker
            position={location.position}
            accuracyMeters={location.accuracy ?? undefined}
          />
        )}
      </WaymateMap>
      {view === "chat" && (
        <MateChat
          onClose={close}
          onRoute={setRoute}
          // The driving screen plugs in here. Until it lands, Start trip just
          // closes the chat and leaves the route on the map.
          onStartTrip={close}
        />
      )}
      {view === "add" && <AddTripPanel service={mockTripService} onClose={close} />}
      {view === "history" && <TripHistory service={mockTripService} onClose={close} />}
    </main>
  )
}

export default App
