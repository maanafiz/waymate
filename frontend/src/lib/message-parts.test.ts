import { describe, expect, it } from "vitest"
import { parseMessageParts } from "./message-parts"

const plan = { from: null, to: "Avalon Mall", stops: ["Fuel"], arriveBy: "16:30" }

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
      { to: "" },
      { from: null, to: "A", stops: "B" },
      { from: 5, to: "A", stops: [] },
      { from: null, to: "A", stops: [], arriveBy: "25:99" },
      { from: null, to: "A", stops: Array(11).fill("X") },
      { from: null, to: "x".repeat(201), stops: [] },
    ]
    for (const request of cases) {
      expect(parseMessageParts([{ type: "trip-plan", request }])[0].type).toBe("text")
    }
    expect(
      parseMessageParts([{ type: "trip-plan", request: plan, departAt: "not a date" }])[0].type,
    ).toBe("text")
  })

  it("strips fields the model was not asked for, such as coordinates", () => {
    const [part] = parseMessageParts([
      { type: "trip-plan", request: { ...plan, path: [{ lat: 1, lng: 2 }] }, route: { evil: true } },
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
