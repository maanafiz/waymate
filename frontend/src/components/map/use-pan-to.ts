import { useCallback } from "react"
import { useMap } from "@vis.gl/react-google-maps"

import type { LatLng } from "@/lib/geo"

/**
 * Returns a function that smoothly moves the map to a position. With a zoom,
 * it goes there in one jump, so the zoom and the move can't interrupt each other.
 * Must be used inside <WaymateMap>. Does nothing until the map has loaded.
 */
export function usePanTo() {
  const map = useMap()

  return useCallback(
    (position: LatLng, zoom?: number) => {
      if (!map) return
      if (zoom === undefined) map.panTo(position)
      else map.moveCamera({ center: position, zoom })
    },
    [map],
  )
}
