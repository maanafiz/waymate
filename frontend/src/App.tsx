import { useState } from "react"
import { SparklesIcon, XIcon } from "lucide-react"

import { MateChat } from "@/components/chat/MateChat"
import { LocationControls } from "@/components/LocationControls"
import { MapControls } from "@/components/MapControls"
import { OfflineNotice } from "@/components/OfflineNotice"
import { ZoomButtons } from "@/components/ZoomButtons"
import { RouteLayer, UserLocationMarker, WaymateMap } from "@/components/map"
import { Button } from "@/components/ui/button"
import { useCurrentLocation } from "@/hooks/useCurrentLocation"
import type { Route } from "@/lib/route"
import { DrivingScreen } from "@/components/nav"
import { AddTripPanel, TripHistory, mockTripService } from "@/components/trip"

type View = "chat" | "add" | "history" | null

function App() {
  // One panel at a time, as in the design.
  const [view, setView] = useState<View>(null)
  const close = () => setView(null)
  const location = useCurrentLocation()
  // Set when the location banner sends the user to type a starting address.
  const [focusFrom, setFocusFrom] = useState(false)
  const gpsBlocked = location.status === "denied" || location.status === "unavailable"
  // The route Mate last suggested. It stays on the map until replaced or cleared.
  const [route, setRoute] = useState<Route | null>(null)
  // The route being driven, or null when not on a trip.
  const [driving, setDriving] = useState<Route | null>(null)
  // Keep the route clear of the chat panel (right side on desktop, bottom sheet on mobile).
  const desktop = window.matchMedia("(min-width: 768px)").matches
  const routePadding = desktop
    ? { top: 80, right: 420, bottom: 80, left: 80 }
    : { top: 80, right: 40, bottom: Math.round(window.innerHeight * 0.55), left: 40 }

  // While driving, keep the route clear of the top banner and bottom bar.
  const drivingPadding = { top: 210, right: 40, bottom: 260, left: 40 }

  return (
    <main className="h-svh w-full">
      <OfflineNotice />
      <WaymateMap
        overlay={
          driving ? (
            <DrivingScreen
              route={driving}
              location={location}
              onSave={(startedAt) => {
                const d = driving
                void mockTripService.saveTrip({
                  id: crypto.randomUUID(),
                  name: d.destination.label,
                  date: startedAt.toLocaleDateString("en-CA"),
                  km: d.totalKm,
                  from: null,
                  to: d.destination.label,
                  legs: d.legs,
                  departedAt: startedAt.toLocaleTimeString("en-GB", {
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                })
              }}
              onClose={() => {
                setDriving(null)
                setRoute(null)
              }}
            />
          ) : (
          <>
            <ZoomButtons />
            <LocationControls
              {...location}
              hidden={view !== null}
              onEnterAddress={() => {
                setFocusFrom(true)
                setView("add")
              }}
            >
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
              onAddTrip={() => {
                setFocusFrom(false)
                setView("add")
              }}
            />
          </>
          )
        }
      >
        {route && <RouteLayer route={route} padding={driving ? drivingPadding : routePadding} />}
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
          onStartTrip={(r) => {
            close()
            setRoute(r)
            setDriving(r)
          }}
        />
      )}
      {view === "add" && <AddTripPanel service={mockTripService} onClose={close} onStartTrip={(r) => { close(); setRoute(r); setDriving(r) }} gpsBlocked={gpsBlocked} focusFrom={focusFrom} />}
      {view === "history" && <TripHistory service={mockTripService} onClose={close} />}
    </main>
  )
}

export default App
