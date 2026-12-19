import { useState } from "react"
import { SparklesIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { MateChat } from "@/components/chat/MateChat"

function App() {
  const [chatOpen, setChatOpen] = useState(true)

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 bg-background">
      <h1 className="text-2xl font-semibold text-foreground">Waymate</h1>
      <Button onClick={() => setChatOpen(true)}>
        <SparklesIcon /> Ask Mate
      </Button>
      {chatOpen && <MateChat onClose={() => setChatOpen(false)} />}
    </main>
  )
}

export default App
