import { useEffect, useRef, type ReactNode } from "react"

import { usePanTo } from "@/components/map"
import type { CurrentLocation } from "@/hooks/useCurrentLocation"
import { LocateMeButton } from "./LocateMeButton"
import { LocationNotice } from "./LocationNotice"

const LOCATE_ZOOM = 16

/**
 * Locate-me button and notice, laid over the map (bottom right).
 * Pass it to <WaymateMap overlay>, since it needs usePanTo().
 */
type Props = CurrentLocation & {
  /** Controls stacked above the locate button (e.g. zoom). */
  above?: ReactNode
  /** Controls stacked below the locate button (e.g. Ask Mate). */
  children?: ReactNode
  /** Hide the stack (e.g. while a panel covers the corner) without unmounting. */
  hidden?: boolean
}

export function LocationControls({ status, position, request, above, children, hidden }: Props) {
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
    <div className={`pointer-events-none absolute bottom-10 right-4 z-10 flex flex-col items-end gap-2 [&>*]:pointer-events-auto${hidden ? " hidden" : ""}`}>
      <LocationNotice status={status} />
      {above}
      <LocateMeButton status={status} onClick={onClick} className="shadow-lg" />
      {children}
    </div>
  )
}
