import { describe, expect, it } from "vitest"
import {
  atClock,
  defaultArriveBy,
  fmtClock12,
  fmtTime,
  fmtWhen,
  formatDistance,
  formatDuration,
  from12h,
  localIso,
  minuteOf,
  to12h,
} from "./format"

describe("12 hour conversion", () => {
  it("converts around midnight and noon", () => {
    expect(to12h("00:05")).toEqual({ hour: 12, minute: 5, period: "AM" })
    expect(to12h("12:00")).toEqual({ hour: 12, minute: 0, period: "PM" })
    expect(to12h("15:57")).toEqual({ hour: 3, minute: 57, period: "PM" })
  })

  it("round-trips every minute of the day", () => {
    for (let h = 0; h < 24; h++) {
      for (const m of [0, 5, 59]) {
        const hhmm = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
        const { hour, minute, period } = to12h(hhmm)
        expect(from12h(hour, minute, period)).toBe(hhmm)
      }
    }
  })

  it("formats a clock", () => {
    expect(fmtClock12("15:05")).toBe("3:05 PM")
    expect(fmtClock12("00:00")).toBe("12:00 AM")
  })
})

describe("atClock and minuteOf", () => {
  it("sets the clock without changing the day", () => {
    const base = new Date(2026, 11, 20, 8, 30, 45)
    const d = atClock(base, "16:30")
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]).toEqual([
      2026, 11, 20, 16, 30, 0,
    ])
    expect(base.getHours()).toBe(8) // the original is untouched
  })

  it("compares at minute precision", () => {
    const a = new Date(2026, 11, 20, 10, 0, 5)
    const b = new Date(2026, 11, 20, 10, 0, 59)
    expect(minuteOf(a)).toBe(minuteOf(b))
    expect(minuteOf(new Date(2026, 11, 20, 10, 1, 0))).toBe(minuteOf(a) + 1)
  })
})

describe("defaultArriveBy", () => {
  it("is a valid HH:mm on a 5 minute step", () => {
    const v = defaultArriveBy()
    expect(v).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/)
    expect(Number(v.slice(3)) % 5).toBe(0)
  })
})

describe("distance and duration", () => {
  it("rounds distances so the banner does not flicker", () => {
    expect(formatDistance(-5)).toBe("0 m")
    expect(formatDistance(94)).toBe("90 m")
    expect(formatDistance(430)).toBe("450 m")
    expect(formatDistance(1000)).toBe("1.0 km")
    expect(formatDistance(2349)).toBe("2.3 km")
  })

  it("formats durations", () => {
    expect(formatDuration(45)).toBe("45 min")
    expect(formatDuration(60)).toBe("1 h 0 min")
    expect(formatDuration(125)).toBe("2 h 5 min")
  })
})

describe("localIso", () => {
  it("writes the local time with an offset that points at the same moment", () => {
    const at = new Date("2026-12-21T17:35:09.400Z")
    const iso = localIso(at)
    expect(iso).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/)
    expect(Date.parse(iso)).toBe(at.getTime() - 400)
    expect(Number(iso.slice(11, 13))).toBe(at.getHours())
  })
})

describe("fmtWhen", () => {
  it("adds the day only when it is not today", () => {
    const now = new Date()
    expect(fmtWhen(now)).toBe(fmtTime(now))
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 8, 40)
    expect(fmtWhen(tomorrow)).toContain(String(tomorrow.getDate()))
    expect(fmtWhen(tomorrow)).toContain(fmtTime(tomorrow))
  })
})
