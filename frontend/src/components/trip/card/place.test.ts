import { describe, expect, it } from "vitest"
import { routeTitle, tripTitle } from "./place"
import { isGpsStart, type Trip } from "@/domain/trip"

const legs = [{ label: "Avalon Mall" }] as Parameters<typeof routeTitle>[1]
const at = (label: string, gps?: boolean) => ({ label, lat: 47.5, lng: -52.7, ...(gps && { gps }) })

describe("titles", () => {
  it("name the start by its address", () => {
    expect(routeTitle("123 Water St", legs)).toBe("123 Water St to Avalon Mall")
    expect(tripTitle({ from: at("123 Water St", true), to: "Avalon Mall" })).toBe("123 Water St to Avalon Mall")
  })

  it("fall back to Current location when the address is unknown", () => {
    expect(routeTitle(null, legs)).toBe("Current location to Avalon Mall")
    expect(tripTitle({ from: null, to: "Avalon Mall" } as Pick<Trip, "from" | "to">)).toBe("Current location to Avalon Mall")
  })
})

describe("isGpsStart", () => {
  it("goes by the flag, not the label", () => {
    expect(isGpsStart(at("123 Water St", true))).toBe(true)
    expect(isGpsStart(at("Current location"))).toBe(false)
    expect(isGpsStart(at("Avalon Mall"))).toBe(false)
  })
})
