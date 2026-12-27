import { useState } from "react"
import { XIcon } from "lucide-react"
import { toast } from "sonner"

import { fallbackDestination } from "@/components/chat/fallback-destination"
import { MateChat } from "@/components/chat/MateChat"
import { chatAgent, tripService } from "@/services"
import { useChat, type ChatFailure } from "@/components/chat/use-chat"
import { LocationControls } from "@/components/map/controls/LocationControls"
import { MapControls } from "@/components/map/controls/MapControls"
import { OfflineNotice } from "@/components/shared/OfflineNotice"
import { MateIcon } from "@/components/shared/MateIcon"
import { Toaster } from "@/components/ui/sonner"
import { ZoomButtons } from "@/components/map/controls/ZoomButtons"
import { RouteLayer, UserLocationMarker, WaymateMap } from "@/components/map"
import { Button } from "@/components/ui/button"
import { useCurrentLocation, type CurrentLocation } from "@/hooks/use-current-location"
import type { LatLng } from "@/lib/geo"
import { useTripSession } from "@/hooks/use-trip-session"
import { useViewport } from "@/hooks/use-viewport"
import { DrivingScreen, isAtStart } from "@/components/nav"
import { AddTripPanel, TripHistory, useTripDraft } from "@/components/trip"

type View = "chat" | "add" | "history" | null

function App() {
  // One panel at a time, as in the design.
  const [view, setView] = useState<View>(null)
  const close = () => setView(null)
  const gps = useCurrentLocation()
  // Mock: a position set while driving. It replaces the device's GPS until the driving screen closes.
  const [simulated, setSimulated] = useState<LatLng | null>(null)
  const location: CurrentLocation = simulated
    ? { ...gps, status: "granted", position: simulated, accuracy: null }
    : gps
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
  const chat = useChat(chatAgent, location.status === "denied" ? null : location.position)

  // Chat failed: open the form with the destination filled in. The rest of the form is left as typed.
  function openAddTrip(failure: ChatFailure) {
    const before = tripDraft.to
    const to = fallbackDestination(failure)
    tripDraft.setTo(to)
    if (before.text && before.text !== to.text) {
      toast(`Replaced "${before.text}" in To`, {
        action: { label: "Undo", onClick: () => tripDraft.setTo(before) },
      })
    }
    setFocusFrom(false)
    setView("add")
  }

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
              simulated={simulated !== null}
              onSimulate={setSimulated}
              onFinish={session.finishTrip}
              onArrived={session.arrived}
              onReroute={session.reroute}
              onClose={() => {
                session.endDriving()
                setSimulated(null)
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
                tripDraft.setTypedFrom(true)
                setView("add")
              }}
            >
              <Button
                className="h-11 rounded-full px-4 shadow-lg"
                onClick={() => setView("chat")}
              >
                <MateIcon motion="full" /> Mate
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
        {route && <RouteLayer route={route} padding={driving ? drivingPadding : routePadding} fit={!driving || !isAtStart(driving.route, location.position)} />}
        {location.position && (
          <UserLocationMarker
            position={location.position}
            accuracyMeters={location.accuracy ?? undefined}
            simulated={simulated !== null}
          />
        )}
      </WaymateMap>
      {view === "chat" && (
        <MateChat
          chat={chat}
          onClose={close}
          service={tripService}
          onPreview={session.setRoute}
          onCleared={() => session.setRoute(null)}
          onStartTrip={session.startTrip}
          onFallback={openAddTrip}
        />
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
          onDataDeleted={() => {
            chat.reset()
            tripDraft.reset()
            session.clearHistoryRoute()
            session.setRoute(null)
          }}
        />}
    </main>
  )
}

export default App
