import { useCallback } from "react"
import { useMap } from "@vis.gl/react-google-maps"

/**
 * Returns zoomIn / zoomOut functions that change the map zoom by one level.
 * Must be used inside <WaymateMap>. Does nothing until the map has loaded.
 */
export function useZoom() {
  const map = useMap()

  const zoomBy = useCallback(
    (delta: number) => {
      if (!map) return
      map.setZoom((map.getZoom() ?? 0) + delta)
    },
    [map],
  )

  const zoomIn = useCallback(() => zoomBy(1), [zoomBy])
  const zoomOut = useCallback(() => zoomBy(-1), [zoomBy])
  return { zoomIn, zoomOut }
}
