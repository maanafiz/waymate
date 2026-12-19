import { MinusIcon, PlusIcon } from "lucide-react"

import { useZoom } from "@/components/map"
import { Button } from "@/components/ui/button"

/** Round zoom in / out buttons (top right). Must be used inside <WaymateMap>. */
export function ZoomButtons() {
  const { zoomIn, zoomOut } = useZoom()
  return (
    <div className="absolute top-4 right-4 z-10 flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11 rounded-full bg-card shadow-lg [&_svg:not([class*='size-'])]:size-[22px]"
        onClick={zoomIn}
        aria-label="Zoom in"
      >
        <PlusIcon />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11 rounded-full bg-card shadow-lg [&_svg:not([class*='size-'])]:size-[22px]"
        onClick={zoomOut}
        aria-label="Zoom out"
      >
        <MinusIcon />
      </Button>
    </div>
  )
}
