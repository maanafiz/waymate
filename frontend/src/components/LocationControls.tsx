import { useEffect, useRef } from "react"

import { usePanTo } from "@/components/map"
import type { CurrentLocation } from "@/hooks/useCurrentLocation"
import { LocateMeButton } from "./LocateMeButton"
import { LocationNotice } from "./LocationNotice"

const LOCATE_ZOOM = 16

/**
 * Locate-me button and notice, laid over the map (bottom left).
 * Pass it to <WaymateMap overlay>, since it needs usePanTo().
 */
export function LocationControls({ status, position, request }: CurrentLocation) {
  const panTo = usePanTo()
  const centered = useRef(false)

  // Center once on the first fix, then leave the map to the user.
  useEffect(() => {
    if (position && !centered.current) {
      centered.current = true
      panTo(position, LOCATE_ZOOM)
    }
  }, [position, panTo])

  const onClick = () => {
    if (position) panTo(position, LOCATE_ZOOM)
    else request()
  }

  return (
    <div className="pointer-events-none absolute bottom-4 left-4 z-10 flex flex-col items-start gap-2 [&>*]:pointer-events-auto">
      <LocationNotice status={status} />
      <LocateMeButton status={status} onClick={onClick} className="shadow-lg" />
    </div>
  )
}
