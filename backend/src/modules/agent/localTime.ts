/** Time maths for the person's clock: our clock says which moment it is, their `now` says which offset they are in. */

const MINUTE = 60_000
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Minutes east of UTC, from a time such as 2026-12-21T14:05:00-03:30. */
export function offsetMinutes(isoWithOffset: string): number {
  const match = /([+-])(\d{2}):?(\d{2})?$/.exec(isoWithOffset)
  if (!match) return 0
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0)
  return match[1] === '-' ? -minutes : minutes
}

/** A moment as the person's clock shows it: 2026-12-21T14:05:00-03:30. */
export function localIso(at: Date, offset: number): string {
  const shifted = new Date(at.getTime() + offset * MINUTE).toISOString().slice(0, 19)
  const abs = Math.abs(offset)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${shifted}${offset < 0 ? '-' : '+'}${two(Math.floor(abs / 60))}:${two(abs % 60)}`
}

/** For the model: "Monday 2026-12-21 14:05". */
export function localLabel(at: Date, offset: number): string {
  const shifted = new Date(at.getTime() + offset * MINUTE)
  return `${WEEKDAYS[shifted.getUTCDay()]} ${shifted.toISOString().slice(0, 10)} ${shifted.toISOString().slice(11, 16)}`
}

/** How far ahead an "arrive by" time may be. Further than this, it is taken to have passed. */
export const ARRIVE_WITHIN_MINUTES = 12 * 60

/** Whole minutes from the person's clock to the next HH:mm, past midnight if need be. Null if that is more than 12 hours away. */
export function minutesUntil(hhmm: string, at: Date, offset: number): number | null {
  const shifted = new Date(at.getTime() + offset * MINUTE)
  const now = shifted.getUTCHours() * 60 + shifted.getUTCMinutes()
  const [hours, minutes] = hhmm.split(':').map(Number)
  const ahead = (hours * 60 + minutes - now + 1440) % 1440
  return ahead <= ARRIVE_WITHIN_MINUTES ? ahead : null
}

/** The person's clock `minutes` from the start of this minute, as 24-hour HH:mm. */
export function clockAfter(at: Date, offset: number, minutes: number): string {
  const start = Math.floor(at.getTime() / MINUTE) * MINUTE
  return new Date(start + (offset + minutes) * MINUTE).toISOString().slice(11, 16)
}
