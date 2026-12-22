// ask_user: several place questions on one card, in slot order, with the rules code enforces.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createPlaceRegistry } from '../placeRegistry.js'
import { askUser } from './askUser.js'
import type { RunContext } from './registry.js'

const here = { lat: 47.57, lng: -52.73 }
const known = (n: number) => ({ placeId: `g${n}`, name: `Place ${n}`, address: `${n} Water St`, lat: 47.5 + n / 100, lng: -52.7 })

/** A turn whose context already holds p1..p6 (as if the client sent them back). */
function turn() {
  const places = createPlaceRegistry(here, [1, 2, 3, 4, 5, 6].map(known))
  return { places, signal: new AbortController().signal, routes: new Map(), routed() {}, spend() {}, status() {} } as unknown as RunContext
}
const run = (args: unknown, ctx = turn()) => askUser('fake').run(args, ctx)

describe('ask_user', () => {
  it('puts the questions in slot order: start, destination, then stops by position', async () => {
    const out = await run({
      questions: [
        { slot: 'destination', question: 'Which salon?', placeIds: ['p3', 'p4'] },
        { slot: 'start', question: 'Where do you start?', placeIds: ['p1', 'p2'] },
      ],
    })
    assert.ok('end' in out && out.end.type === 'place-choices')
    assert.deepEqual(out.end.questions.map((q) => q.id), ['start', 'destination'])
    assert.deepEqual(out.end.questions[1].places.map((p) => p.placeId), ['g3', 'g4'])
    assert.ok(out.end.questions[0].places.every((p) => typeof p.distanceM === 'number'))
    assert.equal(out.end.source, 'fake')
  })

  it('orders stops by their position and names each by it', async () => {
    const out = await run({
      questions: [
        { slot: 'stop', stopIndex: 1, question: 'Which pharmacy?', placeIds: ['p5'] },
        { slot: 'stop', stopIndex: 0, question: 'Which gas station?', placeIds: ['p3', 'p4'] },
      ],
    })
    assert.ok('end' in out && out.end.type === 'place-choices')
    assert.deepEqual(out.end.questions.map((q) => [q.id, q.stopIndex]), [['stop-0', 0], ['stop-1', 1]])
  })

  it('still takes a single question', async () => {
    const out = await run({ questions: [{ slot: 'destination', question: 'Which mall?', placeIds: ['p1', 'p2'] }] })
    assert.ok('end' in out && out.end.type === 'place-choices' && out.end.questions.length === 1)
  })

  it('refuses a stop question on the same card as a destination question', async () => {
    const out = await run({
      questions: [
        { slot: 'destination', question: 'Which mall?', placeIds: ['p1', 'p2'] },
        { slot: 'stop', stopIndex: 0, question: 'Which gas station?', placeIds: ['p3', 'p4'] },
      ],
    })
    assert.ok('invalid' in out)
    assert.match(out.invalid, /Ask the destination first; ask about stops in the next turn/)
  })

  it('refuses two questions for the same slot, or a stop position on another slot', async () => {
    const twice = await run({
      questions: [
        { slot: 'destination', question: 'Which mall?', placeIds: ['p1'] },
        { slot: 'destination', question: 'Or which salon?', placeIds: ['p2'] },
      ],
    })
    assert.ok('invalid' in twice && /at most one question per slot/.test(twice.invalid))
    const sameStop = await run({
      questions: [
        { slot: 'stop', stopIndex: 0, question: 'Which gas?', placeIds: ['p1'] },
        { slot: 'stop', question: 'Which coffee?', placeIds: ['p2'] },
      ],
    })
    assert.ok('invalid' in sameStop && /at most one question per slot/.test(sameStop.invalid))
    const misplaced = await run({ questions: [{ slot: 'start', stopIndex: 0, question: 'Where?', placeIds: ['p1'] }] })
    assert.ok('invalid' in misplaced && /stopIndex is only for a stop/.test(misplaced.invalid))
  })

  it('takes up to ten questions, one per slot, and refuses eleven', async () => {
    const stops = Array.from({ length: 8 }, (_, i) => ({ slot: 'stop', stopIndex: i, question: `Which stop ${i + 1}?`, placeIds: ['p1'] }))
    const start = { slot: 'start', question: 'Which start?', placeIds: ['p2'] }
    const destination = { slot: 'destination', question: 'Which destination?', placeIds: ['p3'] }
    // Every slot but the destination: the start and all eight stops.
    const nine = await run({ questions: [start, ...stops] })
    assert.ok('end' in nine && nine.end.type === 'place-choices' && nine.end.questions.length === 9)
    // Ten fits the limit, but the destination with stops is refused by the slot rule, not by the count.
    const ten = await run({ questions: [start, destination, ...stops] })
    assert.ok('invalid' in ten && /Ask the destination first/.test(ten.invalid) && !/at most|too_big|10/.test(ten.invalid))
    const eleven = await run({ questions: [start, destination, ...stops, { slot: 'stop', stopIndex: 0, question: 'Again?', placeIds: ['p1'] }] })
    assert.ok('invalid' in eleven && /10/.test(eleven.invalid))
  })

  it('refuses an empty card and an id nobody handed out', async () => {
    assert.ok('invalid' in (await run({ questions: [] })))
    const unknown = await run({ questions: [{ slot: 'destination', question: 'Which?', placeIds: ['p9'] }] })
    assert.ok('invalid' in unknown && /Unknown place id "p9"/.test(unknown.invalid))
  })
})
