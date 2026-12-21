import { useEffect, useRef, useState } from "react"
import { needsLookup } from "@/lib/address"
import type { LatLng } from "@/lib/geo"
import { lookUpAddress } from "@/lib/reverse-geocode"

/** loading: no answer yet. ready: `address` is set. failed: no address (no results, no key, or Geocoding is not enabled). */
export type AddressStatus = "loading" | "ready" | "failed"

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
    lookUpAddress(position)
      .catch(() => null)
      .then((a) => {
        if (id === latest.current) setAddress((prev) => a ?? prev ?? null)
      })
  }, [position])

  return { address: address ?? null, status: address === undefined ? "loading" : address ? "ready" : "failed" }
}
