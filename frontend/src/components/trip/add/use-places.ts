import { useCallback, useEffect, useRef, useState } from "react"
import type { RoutePoint } from "@/domain/route"
import type { LatLng } from "@/lib/geo"

export type PlaceSuggestion = {
  placeId: string
  name: string
  address: string
  /** Full single-line text, used to fill the field. */
  text: string
  /** Fetching its location here, inside the autocomplete session, keeps the billing as one session. */
  place: google.maps.places.Place
}

/** ready: Places loaded. unavailable: no key, load failure or request failure, so fields fall back to plain text. */
export type PlacesStatus = "loading" | "ready" | "unavailable"

const WAIT_MS = 10_000
/** Suggestions near the bias point rank first. Soft: places further away still appear. */
const BIAS_RADIUS_M = 50_000

/**
 * Google Places autocomplete (new API). Relies on the Maps script that <APIProvider>
 * adds to the page, so it waits for google.maps.importLibrary to exist.
 *
 * Results are biased toward the device position, or the last place picked when
 * there is no fix (e.g. location denied), or not biased at all if neither exists.
 */
export function usePlaces(position: LatLng | null = null) {
  const [status, setStatus] = useState<PlacesStatus>("loading")
  const lib = useRef<google.maps.PlacesLibrary | null>(null)
  // Refs, so the debounced search always reads the latest fix without refetching on every GPS tick.
  const here = useRef(position)
  const lastPicked = useRef<LatLng | null>(null)
  useEffect(() => {
    here.current = position
  }, [position])

  useEffect(() => {
    let cancelled = false
    const started = Date.now()
    const timer = window.setInterval(async () => {
      if (cancelled) return
      if (typeof google !== "undefined" && google.maps?.importLibrary) {
        window.clearInterval(timer)
        try {
          const l = (await google.maps.importLibrary("places")) as google.maps.PlacesLibrary
          if (cancelled) return
          lib.current = l
          setStatus("ready")
        } catch {
          if (!cancelled) setStatus("unavailable")
        }
      } else if (Date.now() - started > WAIT_MS) {
        window.clearInterval(timer)
        setStatus("unavailable")
      }
    }, 250)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  const newToken = useCallback(() => new lib.current!.AutocompleteSessionToken(), [])

  /** Throws if the request fails. */
  const suggest = useCallback(
    async (input: string, token: google.maps.places.AutocompleteSessionToken) => {
      const center = here.current ?? lastPicked.current
      let suggestions
      try {
        ;({ suggestions } = await lib.current!.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input,
          sessionToken: token,
          ...(center && { locationBias: { center, radius: BIAS_RADIUS_M }, origin: center }),
        }))
      } catch (e) {
        setStatus("unavailable")
        throw e
      }
      return suggestions.flatMap((s): PlaceSuggestion[] => {
        const p = s.placePrediction
        if (!p) return []
        return [
          {
            placeId: p.placeId,
            name: p.mainText?.text ?? p.text.text,
            address: p.secondaryText?.text ?? "",
            text: p.text.text,
            place: p.toPlace(),
          },
        ]
      })
    },
    [],
  )

  /** The place's coordinates. Throws if Google cannot give them. */
  const locate = useCallback(async (s: PlaceSuggestion): Promise<RoutePoint> => {
    await s.place.fetchFields({ fields: ["location"] })
    const loc = s.place.location
    if (!loc) throw new Error("Place has no location")
    lastPicked.current = { lat: loc.lat(), lng: loc.lng() }
    return { label: s.name, lat: loc.lat(), lng: loc.lng() }
  }, [])

  return { status, newToken, suggest, locate }
}
