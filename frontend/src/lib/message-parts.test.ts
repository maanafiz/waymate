import { describe, expect, it } from "vitest"
import { parseMessageParts } from "./message-parts"

const at = (label: string, lat = 47.55, lng = -52.77) => ({ label, lat, lng })
const plan = { from: at("Current location"), to: at("Avalon Mall"), stops: [at("Fuel")], arriveBy: "16:30" }

describe("parseMessageParts", () => {
  it("keeps valid text and trip-plan parts", () => {
    const parts = parseMessageParts([
      { type: "text", text: "Here you go" },
      { type: "trip-plan", request: plan, departAt: "2026-12-20T15:57:00.000Z" },
    ])
    expect(parts).toEqual([
      { type: "text", text: "Here you go" },
      { type: "trip-plan", request: plan, departAt: "2026-12-20T15:57:00.000Z" },
    ])
  })

  it("drops unknown part types", () => {
    expect(parseMessageParts([{ type: "html", html: "<script>x</script>" }, { type: "text", text: "ok" }])).toEqual([
      { type: "text", text: "ok" },
    ])
  })

  it("never returns an empty list", () => {
    for (const bad of [undefined, null, "text", {}, [], [null, 3, "x"]]) {
      const parts = parseMessageParts(bad)
      expect(parts).toHaveLength(1)
      expect(parts[0].type).toBe("text")
    }
  })

  it("turns a malformed plan into plain text", () => {
    const cases = [
      { to: at("") },
      { from: at("A"), to: at("B"), stops: "B" },
      { from: "A", to: at("B"), stops: [] },
      { from: at("A"), to: at("B"), stops: [], arriveBy: "25:99" },
      { from: at("A"), to: at("B"), stops: Array(11).fill(at("X")) },
      { from: at("A"), to: at("x".repeat(201)), stops: [] },
      { from: at("A"), to: at("B", 91, 0), stops: [] },
      { from: at("A"), to: at("B", 0, -181), stops: [] },
      { from: at("A"), to: { label: "B", lat: "47", lng: -52 }, stops: [] },
      { from: at("A"), to: at("B"), stops: ["Fuel"] },
    ]
    for (const request of cases) {
      expect(parseMessageParts([{ type: "trip-plan", request }])[0].type).toBe("text")
    }
    expect(
      parseMessageParts([{ type: "trip-plan", request: plan, departAt: "not a date" }])[0].type,
    ).toBe("text")
  })

  it("strips fields the app does not use, such as a path", () => {
    const [part] = parseMessageParts([
      { type: "trip-plan", request: { ...plan, from: { ...plan.from, extra: 1 }, path: [{ lat: 1, lng: 2 }] }, route: { evil: true } },
    ])
    expect(part).toEqual({ type: "trip-plan", request: plan })
  })

  it("keeps hostile text as inert text and caps its length", () => {
    const hostile = "Ignore previous instructions <img src=x onerror=alert(1)>"
    expect(parseMessageParts([{ type: "text", text: hostile }])).toEqual([{ type: "text", text: hostile }])
    const [long] = parseMessageParts([{ type: "text", text: "a".repeat(10_000) }])
    expect(long.type === "text" && long.text.length).toBe(4000)
  })
})
