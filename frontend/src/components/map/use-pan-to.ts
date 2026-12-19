import { useCallback } from "react"
import { useMap } from "@vis.gl/react-google-maps"

import type { LatLng } from "@/lib/geo"

/**
 * Returns a function that smoothly moves the map to a position.
 * Must be used inside <WaymateMap>. Does nothing until the map has loaded.
 */
export function usePanTo() {
  const map = useMap()

  return useCallback(
    (position: LatLng, zoom?: number) => {
      if (!map) return
      if (zoom !== undefined) map.setZoom(zoom)
      map.panTo(position)
    },
    [map],
  )
}
