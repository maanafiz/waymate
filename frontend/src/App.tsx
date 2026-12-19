import { useState } from "react"
import { Button } from "@/components/ui/button"
import { AddTripPanel, TripHistory, mockTripService } from "@/components/trip"

function App() {
  // Temporary trip demo switcher; real navigation comes with the shared panel.
  const [view, setView] = useState<"add" | "history" | null>("add")
  return (
    <main className="flex min-h-svh flex-col items-center gap-4 bg-background p-6">
      <div className="flex gap-2">
        <Button onClick={() => setView("add")}>Add Trip</Button>
        <Button variant="outline" onClick={() => setView("history")}>
          Trip History
        </Button>
      </div>
      {view === "add" && <AddTripPanel service={mockTripService} onClose={() => setView(null)} />}
      {view === "history" && <TripHistory service={mockTripService} onClose={() => setView(null)} />}
    </main>
  )
}

export default App
