import { useState } from "react"
import { SparklesIcon } from "lucide-react"

import { MateChat } from "@/components/chat/MateChat"
import { LocationControls } from "@/components/LocationControls"
import { MapControls } from "@/components/MapControls"
import { ZoomButtons } from "@/components/ZoomButtons"
import { UserLocationMarker, WaymateMap } from "@/components/map"
import { Button } from "@/components/ui/button"
import { useCurrentLocation } from "@/hooks/useCurrentLocation"
import { AddTripPanel, TripHistory, mockTripService } from "@/components/trip"

type View = "chat" | "add" | "history" | null

function App() {
  // One panel at a time, as in the design.
  const [view, setView] = useState<View>(null)
  const close = () => setView(null)
  const location = useCurrentLocation()

  return (
    <main className="h-svh w-full">
      <WaymateMap
        overlay={
          <>
            <LocationControls
              {...location}
              hidden={view !== null}
              above={<ZoomButtons />}
            >
              <Button
                className="h-11 rounded-full px-4 shadow-lg"
                onClick={() => setView("chat")}
              >
                <SparklesIcon /> Ask Mate
              </Button>
            </LocationControls>
            <MapControls
              hidden={view !== null}
              onHistory={() => setView("history")}
              onAddTrip={() => setView("add")}
            />
          </>
        }
      >
        {location.position && (
          <UserLocationMarker
            position={location.position}
            accuracyMeters={location.accuracy ?? undefined}
          />
        )}
      </WaymateMap>
      {view === "chat" && <MateChat onClose={close} />}
      {view === "add" && <AddTripPanel service={mockTripService} onClose={close} />}
      {view === "history" && <TripHistory service={mockTripService} onClose={close} />}
    </main>
  )
}

export default App
