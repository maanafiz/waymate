import { useRef, useState } from "react"
import { SparklesIcon, XIcon } from "lucide-react"

import { MateChat } from "@/components/chat/MateChat"
import { mockAgent } from "@/components/chat/mockAgent"
import { useChat } from "@/components/chat/use-chat"
import { LocationControls } from "@/components/map/controls/LocationControls"
import { MapControls } from "@/components/map/controls/MapControls"
import { OfflineNotice } from "@/components/shared/OfflineNotice"
import { Toaster } from "@/components/ui/sonner"
import { ZoomButtons } from "@/components/map/controls/ZoomButtons"
import { RouteLayer, UserLocationMarker, WaymateMap } from "@/components/map"
import { Button } from "@/components/ui/button"
import { useCurrentLocation } from "@/hooks/useCurrentLocation"
import { useViewport } from "@/hooks/useViewport"
import type { Route } from "@/domain/route"
import { DrivingScreen } from "@/components/nav"
import { AddTripPanel, TripHistory, mockTripService, useTripDraft } from "@/components/trip"
import type { Trip } from "@/domain/trip"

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
  // The trip being driven (and where it started, null = current location), or null when not on a trip.
  const [driving, setDriving] = useState<{ route: Route; from: string | null } | null>(null)
  // Owned here so the Mate chat and the Add Trip form keep their text when their panels close.
  const chat = useChat(mockAgent, setRoute)
  const tripDraft = useTripDraft()

  // True while the map is showing a past trip opened from History.
  const historyRoute = useRef(false)
  const historyReq = useRef(0)
  function clearHistoryRoute() {
    historyReq.current++
    if (historyRoute.current) {
      historyRoute.current = false
      setRoute(null)
    }
  }
  async function showTripOnMap(t: Trip | null) {
    clearHistoryRoute()
    if (!t) return
    const req = historyReq.current
    try {
      const r = await mockTripService.getDrivingRoute({
        from: t.from,
        to: t.to,
        stops: t.legs.slice(0, -1).map((l) => l.label),
      })
      // Ignore the answer if the user already left this trip.
      if (req !== historyReq.current) return
      historyRoute.current = true
      setRoute(r)
    } catch {
      // The panel still works without the route; the map just stays as it was.
    }
  }

  function startTrip(r: Route, from: string | null) {
    historyReq.current++
    historyRoute.current = false
    close()
    setRoute(r)
    setDriving({ route: r, from })
    tripDraft.reset()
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
              onSave={(startedAt) => {
                const { route: d, from } = driving
                void mockTripService.saveTrip({
                  id: crypto.randomUUID(),
                  name: d.destination.label,
                  date: startedAt.toLocaleDateString("en-CA"),
                  km: d.totalKm,
                  from,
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
                tripDraft.setTypedFrom(true)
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
        <MateChat chat={chat} onClose={close} onStartTrip={(r) => startTrip(r, null)} />
      )}
      {view === "add" && <AddTripPanel service={mockTripService} onClose={close} onStartTrip={startTrip} draft={tripDraft} gpsBlocked={gpsBlocked} focusFrom={focusFrom} />}
      {view === "history" && <TripHistory
          service={mockTripService}
          onSelect={showTripOnMap}
          onClose={() => {
            clearHistoryRoute()
            close()
          }}
          onRepeat={async (t) => {
            const r = await mockTripService.getDrivingRoute({
              from: t.from,
              to: t.to,
              stops: t.legs.slice(0, -1).map((l) => l.label),
            })
            startTrip(r, t.from)
          }}
        />}
    </main>
  )
}

export default App
