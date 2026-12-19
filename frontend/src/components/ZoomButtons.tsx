import { MinusIcon, PlusIcon } from "lucide-react"

import { useZoom } from "@/components/map"
import { Button } from "@/components/ui/button"

/** Round zoom in / out buttons. Must be used inside <WaymateMap>. */
export function ZoomButtons() {
  const { zoomIn, zoomOut } = useZoom()
  return (
    <div className="flex flex-col gap-2">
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
  )
}
