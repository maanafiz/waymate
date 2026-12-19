import { HistoryIcon, MinusIcon, PlusIcon, RouteIcon } from "lucide-react"

import { useZoom } from "@/components/map"
import { Button } from "@/components/ui/button"

type Props = {
  /** Hide everything on the right while a panel is open. */
  hidden: boolean
  onHistory: () => void
  onAddTrip: () => void
}

/**
 * Right-hand controls laid over the map (bottom right): History, Add trip,
 * then zoom in / out. Pass to <WaymateMap overlay>, since it needs useZoom().
 * Sits above the Google copyright line.
 */
export function MapControls({ hidden, onHistory, onAddTrip }: Props) {
  const { zoomIn, zoomOut } = useZoom()
  if (hidden) return null

  return (
    <div className="pointer-events-none absolute right-4 bottom-10 z-10 flex flex-col items-end gap-2 [&>*]:pointer-events-auto">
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
      <div className="mt-2 flex flex-col gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="shadow-lg"
          onClick={zoomIn}
          aria-label="Zoom in"
        >
          <PlusIcon />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="shadow-lg"
          onClick={zoomOut}
          aria-label="Zoom out"
        >
          <MinusIcon />
        </Button>
      </div>
    </div>
  )
}
