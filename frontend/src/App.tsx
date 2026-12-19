import { useState } from "react"
import { SparklesIcon } from "lucide-react"

import { MateChat } from "@/components/chat/MateChat"
import { WaymateMap } from "@/components/map"
import { Button } from "@/components/ui/button"

function App() {
  const [chatOpen, setChatOpen] = useState(true)

  return (
    <main className="h-svh w-full">
      <WaymateMap />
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
