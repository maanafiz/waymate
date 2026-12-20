import { useState } from "react"
import { SparklesIcon, XIcon } from "lucide-react"

import { MateChat } from "@/components/chat/MateChat"
import { chatAgent, tripService } from "@/services"
import { useChat } from "@/components/chat/use-chat"
import { LocationControls } from "@/components/map/controls/LocationControls"
import { MapControls } from "@/components/map/controls/MapControls"
import { OfflineNotice } from "@/components/shared/OfflineNotice"
import { Toaster } from "@/components/ui/sonner"
import { ZoomButtons } from "@/components/map/controls/ZoomButtons"
import { RouteLayer, UserLocationMarker, WaymateMap } from "@/components/map"
import { Button } from "@/components/ui/button"
import { useCurrentLocation } from "@/hooks/use-current-location"
import { useTripSession } from "@/hooks/use-trip-session"
import { useViewport } from "@/hooks/use-viewport"
import { DrivingScreen } from "@/components/nav"
import { AddTripPanel, TripHistory, useTripDraft } from "@/components/trip"

type View = "chat" | "add" | "history" | null

function App() {
  // One panel at a time, as in the design.
  const [view, setView] = useState<View>(null)
  const close = () => setView(null)
  const location = useCurrentLocation()
  // Set when the location banner sends the user to type a starting address.
  const [focusFrom, setFocusFrom] = useState(false)
  const gpsBlocked = location.status === "denied" || location.status === "unavailable"
  // Owned here so the Mate chat and the Add Trip form keep their text when their panels close.
  const tripDraft = useTripDraft()
  const session = useTripSession(
    tripService,
    () => {
      close()
      tripDraft.reset()
    },
    location.position,
  )
  const { route, driving } = session
  const chat = useChat(chatAgent)

  // Keep the route clear of the chat panel (right side on desktop, bottom sheet on mobile).
  const { desktop, height } = useViewport()
  const routePadding = desktop
    ? { top: 80, right: 420, bottom: 80, left: 80 }
    : { top: 80, right: 40, bottom: Math.round(height * 0.55), left: 40 }

  // While driving, keep the route clear of the top banner and bottom bar.
  const drivingPadding = { top: 210, right: 40, bottom: 260, left: 40 }

  return (
    <main className="h-svh w-full">
      <OfflineNotice />
      <Toaster />
      <WaymateMap
        overlay={
          driving ? (
            <DrivingScreen
              route={driving.route}
              location={location}
              onFinish={session.finishTrip}
              onArrived={session.arrived}
              onReroute={session.reroute}
              onClose={session.endDriving}
            />
          ) : (
          <>
            <ZoomButtons />
            <LocationControls
              {...location}
              hidden={view !== null}
              onEnterAddress={() => {
                setFocusFrom(true)
                tripDraft.setTypedFrom(true)
                setView("add")
              }}
            >
              <Button
                className="h-11 rounded-full px-4 shadow-lg"
                onClick={() => setView("chat")}
              >
                <SparklesIcon className="motion-safe:animate-[twinkle_3s_ease-in-out_infinite]" /> Ask Mate
              </Button>
            </LocationControls>
            {route && (
              <Button
                variant="outline"
                className="absolute top-4 left-1/2 z-10 h-9 -translate-x-1/2 rounded-full bg-card px-3 shadow-lg"
                onClick={() => session.setRoute(null)}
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
        <MateChat chat={chat} onClose={close} service={tripService} onPreview={session.setRoute} onStartTrip={(r) => session.startTrip(r, null)} />
      )}
      {view === "add" && <AddTripPanel service={tripService} onClose={close} onStartTrip={session.startTrip} draft={tripDraft} position={location.position} gpsBlocked={gpsBlocked} focusFrom={focusFrom} />}
      {view === "history" && <TripHistory
          service={tripService}
          onSelect={session.showTripOnMap}
          onClose={() => {
            session.clearHistoryRoute()
            close()
          }}
          onRepeat={session.repeatTrip}
        />}
    </main>
  )
}

export default App
