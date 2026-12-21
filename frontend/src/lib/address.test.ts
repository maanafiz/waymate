import { describe, expect, it } from "vitest"
import { addressWithin, MOVE_THRESHOLD_M, needsLookup, shortAddress, type GeocodeResult } from "./address"
import { distanceM } from "./geo"

const result = (formatted: string, parts: Record<string, string> = {}): GeocodeResult => ({
  formatted_address: formatted,
  address_components: Object.entries(parts).map(([type, short_name]) => ({ short_name, types: [type] })),
})

describe("distanceM", () => {
  it("is zero for the same point and about 111 km per degree of latitude", () => {
    const a = { lat: 47.5615, lng: -52.7126 }
    expect(distanceM(a, a)).toBe(0)
    expect(distanceM(a, { lat: a.lat + 1, lng: a.lng })).toBeGreaterThan(111_000)
    expect(distanceM(a, { lat: a.lat + 1, lng: a.lng })).toBeLessThan(111_400)
  })
})

describe("needsLookup", () => {
  const here = { lat: 47.5615, lng: -52.7126 }
  // 0.001 degrees of latitude is about 111 m.
  const north = (deg: number) => ({ lat: here.lat + deg, lng: here.lng })

  it("looks up when there was no earlier lookup", () => {
    expect(needsLookup(null, here)).toBe(true)
  })

  it("does not look up again for small movement", () => {
    expect(needsLookup(here, here)).toBe(false)
    expect(needsLookup(here, north(0.0005))).toBe(false) // ~55 m
  })

  it("looks up again after moving more than the threshold", () => {
    expect(MOVE_THRESHOLD_M).toBe(100)
    expect(needsLookup(here, north(0.0015))).toBe(true) // ~167 m
  })
})

describe("shortAddress", () => {
  it("uses street number and street", () => {
    expect(shortAddress([result("123 Water St, St. John's, NL A1C, Canada", { street_number: "123", route: "Water St" })])).toBe(
      "123 Water St",
    )
  })

  it("uses the street alone when there is no number", () => {
    expect(shortAddress([result("Water St, St. John's", { route: "Water St" })])).toBe("Water St")
  })

  it("skips results with no street and takes the first one that has it", () => {
    expect(shortAddress([result("A1C, Canada", { postal_code: "A1C" }), result("9 Duckworth St", { street_number: "9", route: "Duckworth St" })])).toBe(
      "9 Duckworth St",
    )
  })

  it("falls back to the full address when no result has a street", () => {
    expect(shortAddress([result("St. John's, NL, Canada", { locality: "St. John's" })])).toBe("St. John's, NL, Canada")
  })

  it("is null with no results", () => {
    expect(shortAddress([])).toBeNull()
  })
})

describe("addressWithin", () => {
  it("gives the address when the lookup answers in time", async () => {
    await expect(addressWithin(() => Promise.resolve("123 Water St"), 50)).resolves.toBe("123 Water St")
  })

  it("gives null when the lookup fails", async () => {
    await expect(addressWithin(() => Promise.reject(new Error("REQUEST_DENIED")), 50)).resolves.toBeNull()
  })

  it("gives null when the lookup is too slow", async () => {
    await expect(addressWithin(() => new Promise(() => {}), 20)).resolves.toBeNull()
  })
})
