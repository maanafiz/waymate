import { useEffect } from "react"
import { AdvancedMarker, useMap } from "@vis.gl/react-google-maps"

import type { Route } from "@/lib/route"

type RouteLayerProps = {
  route: Route
  /** Space (px) the map should keep clear when zooming to the route, e.g. under a panel. */
  padding?: { top?: number; right?: number; bottom?: number; left?: number }
}

const ROUTE_COLOR = "#c48a1c" // brand amber; the Polyline API needs a literal colour

/**
 * Draws a route line and its stop markers, and zooms the map to fit it when
 * the route changes. Must be used inside <WaymateMap>.
 */
export function RouteLayer({ route, padding }: RouteLayerProps) {
  const map = useMap()

  useEffect(() => {
    if (!map || route.path.length < 2) return
    const line = new google.maps.Polyline({
      map,
      path: route.path,
      strokeColor: ROUTE_COLOR,
      strokeWeight: 6,
      strokeOpacity: 0.95,
      zIndex: 10,
    })
    return () => line.setMap(null)
  }, [map, route])

  // Fit only when the route itself changes, not when padding changes.
  const { top = 80, right = 80, bottom = 80, left = 80 } = padding ?? {}
  useEffect(() => {
    if (!map || route.path.length < 2) return
    const bounds = new google.maps.LatLngBounds()
    route.path.forEach((p) => bounds.extend(p))
    map.fitBounds(bounds, { top, right, bottom, left })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, route])

  return (
    <>
      {route.legs.map((leg, i) =>
        leg.stop ? (
          <AdvancedMarker
            key={`${leg.label}-${i}`}
            position={leg.stop}
            title={leg.stop.label}
            zIndex={20}
          >
            <span
              className={
                i === route.legs.length - 1
                  ? "block size-5 rounded-full border-[3px] border-card bg-primary shadow-md"
                  : "block size-4 rounded-full border-[3px] border-card bg-brand-amber shadow-md"
              }
            />
          </AdvancedMarker>
        ) : null,
      )}
    </>
  )
}
