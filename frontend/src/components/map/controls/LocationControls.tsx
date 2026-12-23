import { useEffect, useRef, useState, type ReactNode } from "react"
import { useMap } from "@vis.gl/react-google-maps"

import { usePanTo } from "@/components/map"
import type { CurrentLocation } from "@/hooks/use-current-location"
import { cn } from "@/lib/utils"
import { LocateMeButton } from "./LocateMeButton"
import { LocationNotice } from "./LocationNotice"

const LOCATE_ZOOM = 16

/**
 * Locate-me button and notice, laid over the map (bottom right).
 * Pass it to <WaymateMap overlay>, since it needs usePanTo().
 */
type Props = CurrentLocation & {
  /** Controls stacked below the locate button (e.g. the Mate button). */
  children?: ReactNode
  /** Hide the stack (e.g. while a panel covers the corner) without unmounting. */
  hidden?: boolean
  /** Sit to the left of the open right-hand panel instead of in the corner (desktop only). */
  besidePanel?: boolean
  /** Called from the blocked-location notice. */
  onEnterAddress?: () => void
}

export function LocationControls({ status, position, request, children, hidden, besidePanel, onEnterAddress }: Props) {
  const panTo = usePanTo()
  const map = useMap()
  const centeredOnce = useRef(false)
  const [mapCentered, setMapCentered] = useState(false)
  const centered = mapCentered && position !== null

  // The filled icon shows only while the map is centered on the user.
  // Moving the map away sets it back to the default icon.
  useEffect(() => {
    if (!map || !position) return
    const update = () => {
      const bounds = map.getBounds()
      const center = map.getCenter()
      if (!bounds || !center) return
      const span = bounds.toSpan()
      setMapCentered(
        Math.abs(center.lat() - position.lat) < span.lat() * 0.05 &&
          Math.abs(center.lng() - position.lng) < span.lng() * 0.05,
      )
    }
    update()
    const listener = map.addListener("idle", update)
    return () => listener.remove()
  }, [map, position])

  // Center once on the first fix, then leave the map to the user.
  useEffect(() => {
    if (position && !centeredOnce.current) {
      centeredOnce.current = true
      panTo(position, LOCATE_ZOOM)
    }
  }, [position, panTo])

  const onClick = () => {
    if (position) panTo(position, LOCATE_ZOOM)
    else request()
  }

  return (
    <div
      className={cn(
        "pointer-events-none absolute bottom-10 right-4 z-10 flex flex-col items-end gap-2 [&>*]:pointer-events-auto",
        // Panel width (380px) plus its 16px margin and a 16px gap. Below lg there is no room
        // next to History and Add trip, so it sits above them.
        besidePanel && "right-[412px] bottom-36 max-w-[calc(100vw-428px)] lg:bottom-10",
        hidden && "hidden",
      )}
    >
      <LocationNotice status={status} onEnterAddress={onEnterAddress} />
      <LocateMeButton status={status} centered={centered} onClick={onClick} className="shadow-lg" />
      {children}
    </div>
  )
}
