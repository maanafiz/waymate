import { useEffect, useRef, useState } from "react"
import { NavigationIcon } from "lucide-react"
import { useMap } from "@vis.gl/react-google-maps"

import { usePanTo } from "@/components/map"
import { LocateMeButton } from "@/components/map/controls/LocateMeButton"
import { ZoomButtons } from "@/components/map/controls/ZoomButtons"
import { Button } from "@/components/ui/button"
import type { LatLng } from "@/lib/geo"
import type { LocationStatus } from "@/hooks/use-current-location"

const FOLLOW_ZOOM = 17

interface Props {
  position: LatLng | null
  status: LocationStatus
  request: () => void
  /** The user is on the route, so the map can move in close to them. */
  onRoute: boolean
}

/**
 * Map buttons for the driving screen: zoom, locate me and recenter.
 * Follow mode keeps the map on the user's position until the user drags the map.
 * Must be used inside <WaymateMap>.
 */
export function DrivingMapControls({ position, status, request, onRoute }: Props) {
  const map = useMap()
  const panTo = usePanTo()
  const [follow, setFollow] = useState(true)

  // "dragstart" only fires for the user's own drag, not for our panTo calls.
  useEffect(() => {
    if (!map) return
    const listener = map.addListener("dragstart", () => setFollow(false))
    return () => listener.remove()
  }, [map])

  // While following, keep the map on the position (also runs when follow turns on).
  useEffect(() => {
    if (follow && position) panTo(position)
  }, [follow, position, panTo])

  // Move in close once, when the drive starts. After that the zoom is the user's.
  const zoomed = useRef(false)
  useEffect(() => {
    if (zoomed.current || !map || !onRoute || !follow || !position) return
    zoomed.current = true
    panTo(position, FOLLOW_ZOOM)
  }, [map, onRoute, follow, position, panTo])

  const recenter = () => {
    setFollow(true)
    if (position) panTo(position, FOLLOW_ZOOM)
    else request()
  }

  return (
    <div className="absolute top-1/2 right-3 z-10 flex -translate-y-1/2 flex-col items-center gap-2 md:right-4 [&>div]:static">
      <ZoomButtons />
      <LocateMeButton
        status={status}
        centered={follow && position !== null}
        onClick={() => (position ? panTo(position, FOLLOW_ZOOM) : request())}
        className="shadow-lg"
      />
      <Button
        type="button"
        variant={follow ? "default" : "outline"}
        size="icon"
        className="size-10 rounded-full shadow-lg [&_svg:not([class*='size-'])]:size-5"
        onClick={recenter}
        aria-label="Recenter and follow me"
        aria-pressed={follow}
      >
        <NavigationIcon />
      </Button>
    </div>
  )
}
