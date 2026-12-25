// A time is one moment, in milliseconds. The AI passes on the person's words; only this file reads them.
import * as chrono from 'chrono-node'

const MINUTE = 60_000
const HALF_DAY = 12 * 60 * MINUTE

/** The person's clock: the minute their message came in, and how many minutes they are from UTC. */
export interface Clock {
  now: number
  offset: number
}

/** `at` is our clock. `theirTime` is theirs, such as 2026-12-21T14:05:00-03:30: only its offset is used. */
export function clockFor(at: Date, theirTime: string): Clock {
  const asIfUtc = Date.parse(theirTime.replace(/(Z|[+-]\d\d:\d\d)$/, 'Z'))
  return { now: Math.floor(at.getTime() / MINUTE) * MINUTE, offset: (asIfUtc - Date.parse(theirTime)) / MINUTE }
}

/** The moment the person means, or null when their words hold no exact time. "Now" and "ASAP" are `clock.now`. */
export function readTime(said: string, clock: Clock): number | null {
  const words = said.trim().toLowerCase().replace(/^(by|before|at) /, '')
  if (/^(right )?now$|^asap$|^as soon as possible$/.test(words)) return clock.now
  const [found, ...more] = chrono.parse(
    /^\d{1,2}$/.test(words) ? `at ${words}` : words,
    { instant: new Date(clock.now), timezone: clock.offset },
    { forwardDate: /day\b/.test(words) },
  )
  // The whole phrase or nothing: "in an hour and a half" would otherwise be read as an hour.
  if (!found || more.length || found.text.length < words.length || !found.start.isCertain('hour')) return null

  const time = found.start.date().getTime()
  const hour = found.start.get('hour') ?? 0
  if (hour > 12 || found.start.isCertain('meridiem') || /noon|midnight|0\d:/.test(words)) return time
  // No am or pm: 7:00 to 18:59, or the other half of the day when that has passed.
  const am = hour === 12 ? time - HALF_DAY : time
  const [daytime, other] = hour >= 7 && hour < 12 ? [am, am + HALF_DAY] : [am + HALF_DAY, am]
  return daytime > clock.now ? daytime : other
}

/** The exact times in a whole message. Empty when code finds none, such as "half past four" or "30 minutes later". */
export const timesIn = (message: string, clock: Clock): number[] =>
  chrono
    .parse(message, { instant: new Date(clock.now), timezone: clock.offset })
    .map(({ text }) => (/later|earlier/i.test(text) ? null : readTime(text, clock)))
    .filter((time) => time !== null)

const shown = (time: number, { offset }: Clock, format: Intl.DateTimeFormatOptions) =>
  new Date(time + offset * MINUTE).toLocaleString('en-US', { ...format, timeZone: 'UTC' }).replace(/\s/g, ' ')

const dayOf = (time: number, clock: Clock) => shown(time, clock, { weekday: 'short', month: 'short', day: 'numeric' })

/** "Thu, Dec 24, 2:05 PM". */
export const dayAndTime = (time: number, clock: Clock) =>
  `${dayOf(time, clock)}, ${shown(time, clock, { hour: 'numeric', minute: '2-digit' })}`

export const isToday = (time: number, clock: Clock) => dayOf(time, clock) === dayOf(clock.now, clock)

/** How the AI reads a time: "2:05 PM", with the day when it is not today. It only has to repeat it. */
export const timeLabel = (time: number, clock: Clock) =>
  isToday(time, clock) ? shown(time, clock, { hour: 'numeric', minute: '2-digit' }) : dayAndTime(time, clock)

/** "14:05" on the person's clock. */
export const clockTime = (time: number, { offset }: Clock) => new Date(time + offset * MINUTE).toISOString().slice(11, 16)
