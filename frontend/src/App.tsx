import { useState } from "react"
import { HistoryIcon, RouteIcon, SparklesIcon } from "lucide-react"

import { MateChat } from "@/components/chat/MateChat"
import { LocationControls } from "@/components/LocationControls"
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
      <WaymateMap overlay={<LocationControls {...location} />}>
        {location.position && (
          <UserLocationMarker
            position={location.position}
            accuracyMeters={location.accuracy ?? undefined}
          />
        )}
      </WaymateMap>
      {view === null && (
        <div className="fixed right-4 bottom-4 z-10 flex flex-col items-end gap-2">
          <Button
            variant="outline"
            className="h-11 rounded-full bg-card px-4 shadow-lg"
            onClick={() => setView("history")}
          >
            <HistoryIcon /> History
          </Button>
          <Button
            variant="outline"
            className="h-11 rounded-full bg-card px-4 shadow-lg"
            onClick={() => setView("add")}
          >
            <RouteIcon /> Add trip
          </Button>
          <Button
            className="h-11 rounded-full px-4 shadow-lg"
            onClick={() => setView("chat")}
          >
            <SparklesIcon /> Ask Mate
          </Button>
        </div>
      )}
      {view === "chat" && <MateChat onClose={close} />}
      {view === "add" && <AddTripPanel service={mockTripService} onClose={close} />}
      {view === "history" && <TripHistory service={mockTripService} onClose={close} />}
    </main>
  )
}

export default App
