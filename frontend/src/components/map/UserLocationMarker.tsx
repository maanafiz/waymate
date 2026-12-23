import { useEffect, useRef } from "react"
import { AdvancedMarker, useMap, useMapsLibrary } from "@vis.gl/react-google-maps"

import type { LatLng } from "@/lib/geo"

type UserLocationMarkerProps = {
  position: LatLng
  /** GPS accuracy radius in metres. When given, a faint circle shows how sure the fix is. */
  accuracyMeters?: number
  /** True when the position is made up for a demo; the marker then says so. */
  simulated?: boolean
}

/** Accuracy circles larger than this are hidden: they cover the whole screen and say little. */
const MAX_ACCURACY_CIRCLE_METERS = 2000

/**
 * The teal "you are here" dot with its soft halo, from the Home design.
 * Must be used inside <WaymateMap>.
 */
export function UserLocationMarker({ position, accuracyMeters, simulated }: UserLocationMarkerProps) {
  return (
    <>
      <AdvancedMarker
        position={position}
        anchorLeft="-50%"
        anchorTop="-50%"
        zIndex={1000}
        title={simulated ? "Simulated location" : "Your location"}
      >
        <span className="relative flex size-10 items-center justify-center">
          <span className="absolute inset-0 rounded-full border border-brand-amber/40 bg-brand-amber/20 motion-safe:animate-[location-pulse_2.5s_ease-in-out_infinite]" />
          <span className="relative size-4 rounded-full border-2 border-card bg-primary shadow-md" />
        </span>
      </AdvancedMarker>
      {accuracyMeters !== undefined && accuracyMeters <= MAX_ACCURACY_CIRCLE_METERS && (
        <AccuracyCircle center={position} radius={accuracyMeters} />
      )}
    </>
  )
}

function AccuracyCircle({ center, radius }: { center: LatLng; radius: number }) {
  const map = useMap()
  const maps = useMapsLibrary("maps")
  const circleRef = useRef<google.maps.Circle | null>(null)
  const latest = useRef({ center, radius })

  // Create the circle once per map, at the latest position.
  useEffect(() => {
    if (!map || !maps) return
    const primary = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim()
    const circle = new maps.Circle({
      map,
      ...latest.current,
      clickable: false,
      strokeColor: primary,
      strokeOpacity: 0.25,
      strokeWeight: 1,
      fillColor: primary,
      fillOpacity: 0.08,
    })
    circleRef.current = circle
    return () => {
      circle.setMap(null)
      circleRef.current = null
    }
  }, [map, maps])

  // Move and resize it as new fixes arrive, without recreating it.
  useEffect(() => {
    latest.current = { center, radius }
    circleRef.current?.setCenter(center)
    circleRef.current?.setRadius(radius)
  }, [center, radius])

  return null
}
