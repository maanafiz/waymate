import { describe, expect, it } from "vitest"
import { parseChatPlaces, parseMessageParts } from "./message-parts"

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

  it("keeps the trip id of a plan, and drops one that is not an id", () => {
    const tripId = "7d1f3c2a-4b5e-4f60-8a71-9b2c3d4e5f60"
    expect(parseMessageParts([{ type: "trip-plan", tripId, request: plan }])).toEqual([{ type: "trip-plan", tripId, request: plan }])
    expect(parseMessageParts([{ type: "trip-plan", tripId: "../users", request: plan }])).toEqual([{ type: "trip-plan", request: plan }])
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

const found = (name: string, extra: object = {}) => ({ placeId: `id-${name}`, name, address: "48 Kenmount Rd", lat: 47.55, lng: -52.77, ...extra })

describe("parseMessageParts: place choices", () => {
  const question = (extra: object = {}) => ({ id: "destination", slot: "destination", question: "Which one?", places: [found("A", { distanceM: 120 })], ...extra })
  const choices = (questions: object[]) => ({ type: "place-choices", source: "google", questions })
  const first = (part: ReturnType<typeof parseMessageParts>[number]) => (part.type === "place-choices" ? part.questions[0] : undefined)

  it("keeps a valid card and drops extra fields", () => {
    const places = [found("A", { distanceM: 120, html: "<b>" }), found("B", { distanceM: null })]
    expect(parseMessageParts([{ ...choices([question({ places, extra: 1 })]), extra: 1 }])).toEqual([
      choices([question({ places: [found("A", { distanceM: 120 }), found("B", { distanceM: null })] })]),
    ])
  })

  it("keeps several questions in the order sent, with the stop's position only on a stop", () => {
    const start = question({ id: "start", slot: "start", stopIndex: 3 })
    const stop = question({ id: "stop-1", slot: "stop", stopIndex: 1 })
    const [part] = parseMessageParts([choices([start, question(), stop])])
    expect(part.type === "place-choices" && part.questions.map((q) => [q.id, q.slot, q.stopIndex])).toEqual([
      ["start", "start", undefined],
      ["destination", "destination", undefined],
      ["stop-1", "stop", 1],
    ])
  })

  it("reads an older card with one question and no slot", () => {
    const [part] = parseMessageParts([{ type: "place-choices", question: "Which one?", source: "google", places: [found("A")] }])
    expect(part.type === "place-choices" && part.questions).toEqual([{ id: "place", question: "Which one?", places: [{ ...found("A"), distanceM: null }] }])
  })

  it("shows at most 5 places and skips the ones it cannot read", () => {
    const places = [null, found(""), found("x".repeat(201)), found("far", { lat: 91 }), ...["1", "2", "3", "4", "5", "6"].map((n) => found(n))]
    const [part] = parseMessageParts([choices([question({ places })])])
    expect(first(part)?.places.map((p) => p.name)).toEqual(["1", "2", "3", "4", "5"])
  })

  it("shows at most 9 questions, as the backend allows", () => {
    const ids = Array.from({ length: 10 }, (_, i) => `q${i}`)
    const [nine] = parseMessageParts([choices(ids.slice(0, 9).map((id) => question({ id })))])
    expect(nine.type === "place-choices" && nine.questions.length).toBe(9)
    const [part] = parseMessageParts([choices(ids.map((id) => question({ id })))])
    expect(part.type === "place-choices" && part.questions.length).toBe(9)
  })

  it("keeps a question to type, with no places", () => {
    const [part] = parseMessageParts([choices([question({ id: "time", slot: undefined, about: "time", places: [found("A")] }), question()])])
    expect(first(part)).toEqual({ id: "time", about: "time", question: "Which one?", places: [] })
  })

  it("turns a card with anything unusable into plain text", () => {
    for (const bad of [{ places: [] }, { places: "A" }, { question: "" }, { id: "" }, { slot: "home" }, { places: [found("A", { placeId: "" })] }, { about: "home", places: [] }]) {
      expect(parseMessageParts([choices([question(), question(bad)])])[0].type, JSON.stringify(bad)).toBe("text")
    }
    expect(parseMessageParts([choices([])])[0].type).toBe("text")
  })

  it("leaves out a stop position it cannot trust", () => {
    for (const stopIndex of [-1, 8, 1.5, "2"]) {
      expect(first(parseMessageParts([choices([question({ slot: "stop", stopIndex })])])[0])?.stopIndex).toBeUndefined()
    }
  })

  it("replaces a distance it cannot trust with none", () => {
    const [part] = parseMessageParts([choices([question({ places: [found("A", { distanceM: -5 })] })])])
    expect(first(part)?.places[0].distanceM).toBeNull()
  })
})

describe("parseMessageParts: trip plan from chat", () => {
  const arrival = { at: "2026-12-21T16:05:00-03:30", stopMinutes: 10, spareMinutes: 25 }
  const parsed = (part: object) => {
    const [p] = parseMessageParts([{ type: "trip-plan", request: plan, ...part }])
    if (p.type !== "trip-plan") throw new Error("not a plan")
    return p
  }

  it("keeps the arrival check", () => {
    expect(parsed({ arrival }).arrival).toEqual(arrival)
  })

  it("leaves out an arrival check it cannot read but keeps the plan", () => {
    for (const bad of [null, "soon", { stopMinutes: 1 }, { ...arrival, at: "later" }, { ...arrival, stopMinutes: -1 }]) {
      expect(parsed({ arrival: bad }).arrival).toBeUndefined()
    }
    expect(parsed({ arrival: { ...arrival, spareMinutes: "lots" } }).arrival).toEqual({ at: arrival.at, stopMinutes: 10 })
  })

  it("remembers that the start is the device position, and only the start", () => {
    const request = { ...plan, from: { ...plan.from, gps: true }, to: { ...plan.to, gps: true } }
    expect(parsed({ request }).request).toEqual({ ...plan, from: { ...plan.from, gps: true } })
    expect(parsed({ request: { ...plan, from: { ...plan.from, gps: "yes" } } }).request).toEqual(plan)
  })
})

describe("parseChatPlaces", () => {
  it("keeps at most 10 places the server would accept back", () => {
    const places = [found("bad", { address: "x".repeat(501) }), ...Array.from({ length: 12 }, (_, i) => found(`${i}`, { more: 1 }))]
    expect(parseChatPlaces(places)).toEqual(Array.from({ length: 10 }, (_, i) => found(`${i}`)))
    expect(parseChatPlaces("nothing")).toEqual([])
  })
})

describe("parseMessageParts: trip times card", () => {
  const stops = [{ placeId: "g2", name: "Avalon Mall", minutes: 60 }]
  const first = (part: object) => parseMessageParts([part])[0]

  it("keeps a readable card, with a time to choose left empty", () => {
    for (const anchor of [
      { type: "leave", at: "now" },
      { type: "leave", at: "15:00" },
      { type: "leave", at: null },
      { type: "arriveBy", time: "16:30" },
      { type: "arriveBy", time: null },
    ]) {
      expect(first({ type: "trip-times", stops, anchor })).toEqual({ type: "trip-times", stops, anchor })
    }
  })

  it("turns a card it cannot read into plain text", () => {
    for (const bad of [
      { stops, anchor: { type: "leave", at: "soon" } },
      { stops, anchor: { type: "arriveBy", time: "25:00" } },
      { stops: [{ ...stops[0], minutes: 241 }], anchor: { type: "leave", at: "now" } },
      { stops: [{ ...stops[0], name: "" }], anchor: { type: "leave", at: "now" } },
      { stops: "all", anchor: { type: "leave", at: "now" } },
    ]) {
      expect(first({ type: "trip-times", ...bad })).toEqual({ type: "text", text: "Mate asked about the times, but I couldn't read them." })
    }
  })
})

describe("parseMessageParts: times on the trip plan", () => {
  it("keeps each stop's minutes, and drops a number the app would not accept", () => {
    const request = { ...plan, stops: [{ ...at("Fuel"), minutes: 10 }, { ...at("Mall"), minutes: 999 }] }
    const [p] = parseMessageParts([{ type: "trip-plan", request }])
    expect(p.type === "trip-plan" && p.request.stops).toEqual([{ ...at("Fuel"), minutes: 10 }, at("Mall")])
  })

  it("keeps the leave-by and leave-at times of the check", () => {
    const arrival = {
      at: "2026-12-21T16:30:00-03:30",
      leaveBy: "2026-12-21T15:40:00-03:30",
      leaveAt: "nonsense",
      stopMinutes: 30,
      spareMinutes: 95,
    }
    const [p] = parseMessageParts([{ type: "trip-plan", request: plan, arrival }])
    expect(p.type === "trip-plan" && p.arrival).toEqual({
      at: arrival.at,
      leaveBy: arrival.leaveBy,
      stopMinutes: 30,
      spareMinutes: 95,
    })
  })
})
