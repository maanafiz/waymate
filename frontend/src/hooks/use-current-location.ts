import { useCallback, useEffect, useRef, useState } from "react"
import type { LatLng } from "@/lib/geo"

export type LocationStatus =
  | "idle"
  | "requesting"
  | "granted"
  | "denied"
  | "unavailable"
  | "error"

export type CurrentLocation = {
  status: LocationStatus
  position: LatLng | null
  /** Horizontal accuracy radius in meters. */
  accuracy: number | null
  /** When the position was taken, in epoch milliseconds. */
  fixedAt: number | null
  /** Starts watching the user's position. Call from a user gesture. */
  request: () => void
}

const WATCH_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 5_000,
  timeout: 15_000,
}

/**
 * Tracks the user's live position with watchPosition.
 * Nothing is requested until `request()` runs, except when the browser already
 * reports permission as granted, in which case tracking starts on mount.
 */
export function useCurrentLocation(): CurrentLocation {
  const [status, setStatus] = useState<LocationStatus>(() =>
    typeof navigator !== "undefined" && "geolocation" in navigator
      ? "idle"
      : "unavailable"
  )
  const [position, setPosition] = useState<LatLng | null>(null)
  const [accuracy, setAccuracy] = useState<number | null>(null)
  const [fixedAt, setFixedAt] = useState<number | null>(null)
  const watchId = useRef<number | null>(null)

  const request = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setStatus("unavailable")
      return
    }
    if (watchId.current !== null) return
    setStatus("requesting")
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        setAccuracy(pos.coords.accuracy)
        setFixedAt(pos.timestamp)
        setStatus("granted")
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setStatus("denied")
          // The watch is dead after a denial; allow a retry via request().
          if (watchId.current !== null) {
            navigator.geolocation.clearWatch(watchId.current)
            watchId.current = null
          }
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setStatus("unavailable")
        } else {
          // Timeout: keep the watch alive, but surface the problem.
          setStatus("error")
        }
      },
      WATCH_OPTIONS
    )
  }, [])

  // Auto-start only if permission was already granted; never prompt on load.
  // Also reflect a previously denied permission straight away.
  useEffect(() => {
    if (!("permissions" in navigator) || !("geolocation" in navigator)) return
    let cancelled = false
    navigator.permissions
      .query({ name: "geolocation" })
      .then((result) => {
        if (cancelled) return
        if (result.state === "granted") request()
        else if (result.state === "denied") setStatus("denied")
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [request])

  useEffect(
    () => () => {
      if (watchId.current !== null) {
        navigator.geolocation.clearWatch(watchId.current)
        watchId.current = null
      }
    },
    []
  )

  return { status, position, accuracy, fixedAt, request }
}
