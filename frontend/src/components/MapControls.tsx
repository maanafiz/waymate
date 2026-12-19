import { HistoryIcon, RouteIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

type Props = {
  /** Hide the launchers while a panel is open. */
  hidden: boolean
  onHistory: () => void
  onAddTrip: () => void
}

/**
 * Left-hand launchers laid over the map (bottom left): History, then Add trip
 * at the bottom. Sits above the Google logo.
 */
export function MapControls({ hidden, onHistory, onAddTrip }: Props) {
  if (hidden) return null

  return (
    <div className="pointer-events-none absolute bottom-10 left-4 z-10 flex flex-col items-start gap-2 [&>*]:pointer-events-auto">
      <Button
        variant="outline"
        className="h-11 rounded-full bg-card px-4 shadow-lg"
        onClick={onHistory}
      >
        <HistoryIcon /> History
      </Button>
      <Button
        variant="outline"
        className="h-11 rounded-full bg-card px-4 shadow-lg"
        onClick={onAddTrip}
      >
        <RouteIcon /> Add trip
      </Button>
    </div>
  )
}
