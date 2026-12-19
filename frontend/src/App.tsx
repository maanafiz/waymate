import { useState } from "react"
import { HistoryIcon, RouteIcon, SparklesIcon } from "lucide-react"

import { MateChat } from "@/components/chat/MateChat"
import { WaymateMap } from "@/components/map"
import { Button } from "@/components/ui/button"
import { AddTripPanel, TripHistory, mockTripService } from "@/components/trip"

type View = "chat" | "add" | "history" | null

function App() {
  // One panel at a time, as in the design.
  const [view, setView] = useState<View>("chat")
  const close = () => setView(null)

  return (
    <main className="h-svh w-full">
      <WaymateMap />
      {view === null && (
        <div className="fixed right-4 bottom-4 z-10 flex gap-2">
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
