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
