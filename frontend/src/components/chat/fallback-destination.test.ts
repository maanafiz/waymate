import { describe, expect, it } from "vitest"
import { isPlaceChosen } from "@/components/trip/add/place-validation"
import { fallbackDestination } from "./fallback-destination"

describe("fallbackDestination", () => {
  it("fills in the place Mate had routed to as a chosen one", () => {
    const destination = { placeId: "p", name: "Avalon Mall", address: "48 Kenmount Rd", lat: 47.5, lng: -52.7 }
    const to = fallbackDestination({ message: "go to the zoo", destination })
    expect(to).toEqual({
      text: "Avalon Mall, 48 Kenmount Rd",
      placeId: "p",
      point: { label: "Avalon Mall", lat: 47.5, lng: -52.7 },
    })
    expect(isPlaceChosen(to)).toBe(true)
  })

  it("otherwise only types a guess, still to be picked from the list", () => {
    const to = fallbackDestination({ message: "take me to the zoo", destination: null })
    expect(to).toEqual({ text: "zoo" })
    expect(isPlaceChosen(to)).toBe(false)
  })
})
