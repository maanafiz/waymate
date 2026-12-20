import { useCallback, useEffect, useRef, useState } from "react"
import type { RoutePoint } from "@/domain/route"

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

/**
 * Google Places autocomplete (new API). Relies on the Maps script that <APIProvider>
 * adds to the page, so it waits for google.maps.importLibrary to exist.
 */
export function usePlaces() {
  const [status, setStatus] = useState<PlacesStatus>("loading")
  const lib = useRef<google.maps.PlacesLibrary | null>(null)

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
      let suggestions
      try {
        ;({ suggestions } = await lib.current!.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input,
          sessionToken: token,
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
    return { label: s.name, lat: loc.lat(), lng: loc.lng() }
  }, [])

  return { status, newToken, suggest, locate }
}
