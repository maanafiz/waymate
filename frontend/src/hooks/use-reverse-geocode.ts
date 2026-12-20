import { useEffect, useRef, useState } from "react"
import { needsLookup, shortAddress } from "@/lib/address"
import type { LatLng } from "@/lib/geo"

/** loading: no answer yet. ready: `address` is set. failed: no address (no results, no key, or Geocoding is not enabled). */
export type AddressStatus = "loading" | "ready" | "failed"

const WAIT_MS = 10_000

let geocoding: Promise<google.maps.GeocodingLibrary> | null = null

/** Waits for the Maps script that <APIProvider> adds, then loads the geocoding library once. */
function loadGeocoding() {
  geocoding ??= new Promise<google.maps.GeocodingLibrary>((resolve, reject) => {
    const started = Date.now()
    const timer = window.setInterval(() => {
      if (typeof google !== "undefined" && google.maps?.importLibrary) {
        window.clearInterval(timer)
        google.maps.importLibrary("geocoding").then((l) => resolve(l as google.maps.GeocodingLibrary), reject)
      } else if (Date.now() - started > WAIT_MS) {
        window.clearInterval(timer)
        reject(new Error("Maps did not load"))
      }
    }, 250)
  }).catch((e) => {
    geocoding = null
    throw e
  })
  return geocoding
}

async function lookUp(position: LatLng) {
  const { Geocoder } = await loadGeocoding()
  const { results } = await new Geocoder().geocode({ location: position })
  return shortAddress(results)
}

/**
 * The street address of the device position, e.g. "123 Water St". Looked up once
 * when there is a fix, and again only after the device moves more than 100 m.
 * A failed lookup keeps the earlier address, or leaves none (status "failed").
 */
export function useReverseGeocode(position: LatLng | null): { address: string | null; status: AddressStatus } {
  // undefined: not answered yet. null: answered, no address.
  const [address, setAddress] = useState<string | null | undefined>(undefined)
  const lookedUp = useRef<LatLng | null>(null)
  const latest = useRef(0)

  useEffect(() => {
    if (!position || !needsLookup(lookedUp.current, position)) return
    lookedUp.current = position
    const id = ++latest.current
    lookUp(position)
      .catch(() => null)
      .then((a) => {
        if (id === latest.current) setAddress((prev) => a ?? prev ?? null)
      })
  }, [position])

  return { address: address ?? null, status: address === undefined ? "loading" : address ? "ready" : "failed" }
}
