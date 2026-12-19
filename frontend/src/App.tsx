import { useState } from "react"
import { SparklesIcon } from "lucide-react"

import { MateChat } from "@/components/chat/MateChat"
import { LocationControls } from "@/components/LocationControls"
import { UserLocationMarker, WaymateMap } from "@/components/map"
import { Button } from "@/components/ui/button"
import { useCurrentLocation } from "@/hooks/useCurrentLocation"

function App() {
  const [chatOpen, setChatOpen] = useState(true)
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
      {!chatOpen && (
        <Button
          className="fixed right-4 bottom-4 z-10 h-11 rounded-full px-4 shadow-lg"
          onClick={() => setChatOpen(true)}
        >
          <SparklesIcon /> Ask Mate
        </Button>
      )}
      {chatOpen && <MateChat onClose={() => setChatOpen(false)} />}
    </main>
  )
}

export default App
