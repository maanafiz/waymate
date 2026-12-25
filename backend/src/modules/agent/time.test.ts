import assert from 'node:assert/strict'
import { it } from 'node:test'
import { clockFor, dayAndTime, readTime, timesIn } from './time.js'

const at = (theirTime: string) => clockFor(new Date(theirTime), theirTime)
const afternoon = at('2026-12-24T14:05:40-03:30')

it('reads a whole phrase as one moment, or not at all', () => {
  const expected: Record<string, string | null> = {
    'by 3': 'Thu, Dec 24, 3:00 PM',
    '3:30 pm': 'Thu, Dec 24, 3:30 PM',
    '15:30': 'Thu, Dec 24, 3:30 PM',
    'before 4:30 PM': 'Thu, Dec 24, 4:30 PM',
    '8': 'Thu, Dec 24, 8:00 PM',
    '06:30': 'Thu, Dec 24, 6:30 AM',
    'in 10 minutes': 'Thu, Dec 24, 2:15 PM',
    'in 90 minutes': 'Thu, Dec 24, 3:35 PM',
    ASAP: 'Thu, Dec 24, 2:05 PM',
    'tomorrow at 9': 'Fri, Dec 25, 9:00 AM',
    'tomorrow at 3': 'Fri, Dec 25, 3:00 PM',
    'Monday at 3 pm': 'Mon, Dec 28, 3:00 PM',
    'Dec 27 at noon': 'Sun, Dec 27, 12:00 PM',
    '1 pm': 'Thu, Dec 24, 1:00 PM',
    'yesterday at 5 pm': 'Wed, Dec 23, 5:00 PM',
    'in an hour and a half': null,
    'half past 3': null,
    'around 4': null,
    'this afternoon': null,
    tomorrow: null,
    'as late as possible': null,
  }
  for (const [said, label] of Object.entries(expected)) {
    const time = readTime(said, afternoon)
    assert.equal(time && dayAndTime(time, afternoon), label, said)
  }
})

it('reads the same words by the clock of the person who says them', () => {
  const night = at('2026-12-24T02:05:00+01:00')
  const read = (said: string) => dayAndTime(readTime(said, night)!, night)
  assert.equal(read('in 10 minutes'), 'Thu, Dec 24, 2:15 AM')
  assert.equal(read('at 7'), 'Thu, Dec 24, 7:00 AM')
  assert.equal(read('at 3'), 'Thu, Dec 24, 3:00 PM')
})

it('finds the exact times in a whole message, and no others', () => {
  const expected: Record<string, string[]> = {
    'Gas station: Esso · Time: 5:30 pm': ['Thu, Dec 24, 5:30 PM'],
    'leave at 3 pm and be there by 4:15 pm': ['Thu, Dec 24, 3:00 PM', 'Thu, Dec 24, 4:15 PM'],
    '16a burke place, 10 minutes, then 36 ridge road tomorrow at 9': ['Fri, Dec 25, 9:00 AM'],
    'make it 30 minutes later': [],
  }
  for (const [message, times] of Object.entries(expected)) {
    assert.deepEqual(timesIn(message, afternoon).map((t) => dayAndTime(t, afternoon)), times, message)
  }
})
