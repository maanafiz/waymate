/** "3:57 PM" in the user's locale. */
export const fmtTime = (d: Date) =>
  d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })

/** Whole minutes since the epoch, so times compare at minute precision. */
export const minuteOf = (d: Date) => Math.floor(d.getTime() / 60000)

/** A copy of `base` with the clock set to `hhmm` ("HH:mm"). */
export function atClock(base: Date, hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number)
  const d = new Date(base)
  d.setHours(h, m, 0, 0)
  return d
}

/** "Dec 17, 2026", or "Thu, Dec 17, 2026" with `weekday`. `iso` is "YYYY-MM-DD". */
export function fmtDate(iso: string, opts: { weekday?: boolean } = {}) {
  return new Date(iso + "T12:00:00").toLocaleDateString([], {
    weekday: opts.weekday ? "short" : undefined,
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}
