/** "3:57 PM" in the user's locale. */
export const fmtTime = (d: Date) =>
  d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })

/** "3:57 PM", with the day when it is not today: "Dec 25, 8:40 AM". */
export const fmtWhen = (d: Date) =>
  d.toDateString() === new Date().toDateString()
    ? fmtTime(d)
    : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })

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

export const pad2 = (n: number) => String(n).padStart(2, "0")

/** Local time with its offset, e.g. "2026-12-21T14:05:00-03:30". */
export function localIso(d: Date) {
  const offset = -d.getTimezoneOffset()
  const abs = Math.abs(offset)
  const day = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
  return `${day}T${time}${offset < 0 ? "-" : "+"}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`
}

/** "HH:mm" (24 h) into 12 h parts. */
export function to12h(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number)
  return { hour: h % 12 || 12, minute: m, period: h >= 12 ? "PM" : "AM" }
}

/** 12 h parts back into "HH:mm" (24 h). */
export function from12h(hour: number, minute: number, period: string) {
  return `${pad2((hour % 12) + (period === "PM" ? 12 : 0))}:${pad2(minute)}`
}

/** "HH:mm" as "3:05 PM". */
export function fmtClock12(hhmm: string) {
  const { hour, minute, period } = to12h(hhmm)
  return `${hour}:${pad2(minute)} ${period}`
}

/** One hour from now, rounded up to the next 5 minutes, as "HH:mm". */
export function defaultArriveBy() {
  const d = new Date(Date.now() + 60 * 60000)
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** Rounds a distance so the banner doesn't flicker: 10 m steps under 100 m, 50 m steps under 1 km, then 0.1 km. */
export function formatDistance(metres: number): string {
  const m = Math.max(0, metres)
  if (m < 100) return `${Math.round(m / 10) * 10} m`
  if (m < 1000) return `${Math.round(m / 50) * 50} m`
  return `${(m / 1000).toFixed(1)} km`
}

/** "45 min" or "1 h 5 min". */
export function formatDuration(min: number): string {
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`
}
