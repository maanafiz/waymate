import { useRef, useState } from "react"
import type { PlaceValue } from "./PlaceInput"

export interface StopItem extends PlaceValue {
  id: number
  /** How long the person plans to stay; unset means not given. */
  minutes?: number
}

/**
 * The Add Trip form's values. The panel owns this so the form can unmount
 * (summary, loading, error screens) and come back with the same text.
 */
export function useTripDraft() {
  const [from, setFrom] = useState<PlaceValue>({ text: "" })
  // GPS is the default. Tapping From switches to a typed address.
  const [typedFrom, setTypedFrom] = useState(false)
  const [to, setTo] = useState<PlaceValue>({ text: "" })
  const [stops, setStops] = useState<StopItem[]>([])
  const [arriveBy, setArriveBy] = useState("")
  const nextId = useRef(0)

  function reset() {
    setFrom({ text: "" })
    setTypedFrom(false)
    setTo({ text: "" })
    setStops([])
    setArriveBy("")
  }

  return {
    reset,
    from, setFrom,
    typedFrom, setTypedFrom,
    to, setTo,
    stops, setStops,
    arriveBy, setArriveBy,
    newStopId: () => nextId.current++,
  }
}

export type TripDraft = ReturnType<typeof useTripDraft>
