import { useEffect, useState } from "react"
import { AdvancedMarker, useMap } from "@vis.gl/react-google-maps"

import { PlaceBadge } from "@/components/shared/PlaceBadge"
import type { Route } from "@/domain/route"

type RouteLayerProps = {
  route: Route
  /** Space (px) the map should keep clear when zooming to the route, e.g. under a panel. */
  padding?: { top?: number; right?: number; bottom?: number; left?: number }
  /** False keeps the map where it is, for a drive that is already zoomed in. */
  fit?: boolean
}

const ROUTE_COLOR = "#c48a1c" // brand amber; the Polyline API needs a literal colour

/**
 * Draws a route line and its stop markers, and zooms the map to fit it when
 * the route changes. Must be used inside <WaymateMap>.
 */
export function RouteLayer({ route, padding, fit = true }: RouteLayerProps) {
  const map = useMap()
  // Which place's name is showing (tap a marker to toggle it).
  const [open, setOpen] = useState<number | null>(null)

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

  // Fit only when the route itself changes, not when padding or fit changes.
  const { top = 80, right = 80, bottom = 80, left = 80 } = padding ?? {}
  useEffect(() => {
    if (!map || !fit || route.path.length < 2) return
    const bounds = new google.maps.LatLngBounds()
    route.path.forEach((p) => bounds.extend(p))
    map.fitBounds(bounds, { top, right, bottom, left })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, route])

  const places = [
    { kind: "start" as const, point: route.origin },
    ...route.legs.flatMap((leg, i) =>
      leg.stop
        ? [
            {
              kind:
                i === route.legs.length - 1
                  ? ("destination" as const)
                  : ("stop" as const),
              point: leg.stop,
            },
          ]
        : [],
    ),
  ]

  return (
    <>
      {places.map(({ kind, point }, i) => (
        <AdvancedMarker
          key={`${point.label}-${i}`}
          position={point}
          anchorLeft="-50%"
          anchorTop="-50%"
          zIndex={kind === "start" ? 15 : 20}
          onClick={() => setOpen(open === i ? null : i)}
        >
          <div className="relative flex flex-col items-center">
            <PlaceBadge kind={kind} label={point.label} />
            {open === i && (
              <span className="absolute top-full mt-1 rounded-full bg-card px-2 py-0.5 type-meta font-medium whitespace-nowrap shadow-md">
                {point.label}
              </span>
            )}
          </div>
        </AdvancedMarker>
      ))}
    </>
  )
}
