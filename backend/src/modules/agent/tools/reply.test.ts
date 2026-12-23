// reply: what Mate says, with questions on one card in slot order: places to tap, or answers to type.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createPlaceRegistry } from '../placeRegistry.js'
import type { RunContext } from './registry.js'
import { reply } from './reply.js'

const here = { lat: 47.57, lng: -52.73 }
const known = (n: number) => ({ placeId: `g${n}`, name: `Place ${n}`, address: `${n} Water St`, lat: 47.5 + n / 100, lng: -52.7 })

/** A turn whose context already holds p1..p6 (as if the client sent them back). */
function turn() {
  const places = createPlaceRegistry(here, [1, 2, 3, 4, 5, 6].map(known))
  return { places, signal: new AbortController().signal, routes: new Map(), routed() {}, spend() {}, status() {} } as unknown as RunContext
}
const run = (args: unknown, ctx = turn()) => reply('fake').run(args, ctx)
const cardOf = (out: Awaited<ReturnType<typeof run>>) => {
  assert.ok('reply' in out && out.reply.card?.type === 'place-choices', JSON.stringify(out))
  return out.reply.card
}

describe('reply', () => {
  it('is plain words when there are no questions: no card', async () => {
    const out = await run({ text: 'About 18 minutes.' })
    assert.deepEqual(out, { reply: { text: 'About 18 minutes.' } })
  })

  it('puts the questions in slot order: start, destination, then stops by position', async () => {
    const card = cardOf(
      await run({
        text: 'Two quick choices.',
        questions: [
          { slot: 'destination', question: 'Which salon?', placeIds: ['p3', 'p4'] },
          { slot: 'start', question: 'Where do you start?', placeIds: ['p1', 'p2'] },
        ],
      }),
    )
    assert.deepEqual(card.questions.map((q) => q.id), ['start', 'destination'])
    assert.deepEqual(card.questions[1].places.map((p) => p.placeId), ['g3', 'g4'])
    assert.ok(card.questions[0].places.every((p) => typeof p.distanceM === 'number'))
    assert.equal(card.source, 'fake')
  })

  it('asks an open question when it has no places: a time last, a place in its slot', async () => {
    const out = await run({
      text: 'That time has passed.',
      questions: [
        { slot: 'time', question: 'What time must you arrive?' },
        { slot: 'stop', stopIndex: 0, question: 'Which gas station?', placeIds: ['p3', 'p4'] },
        { slot: 'start', question: 'Where are you starting?' },
      ],
    })
    assert.ok('reply' in out && out.reply.text === 'That time has passed.')
    const card = cardOf(out)
    assert.deepEqual(
      card.questions.map((q) => [q.id, q.slot, q.about, q.places.length]),
      [['start', 'start', 'start', 0], ['stop-0', 'stop', undefined, 2], ['time', undefined, 'time', 0]],
    )
  })

  it('refuses two questions for the same slot, a stop position on another slot, or places for the time', async () => {
    const twice = await run({
      text: 'Which?',
      questions: [
        { slot: 'destination', question: 'Which mall?', placeIds: ['p1'] },
        { slot: 'destination', question: 'Or where?' },
      ],
    })
    assert.ok('invalid' in twice && /at most one question per slot/.test(twice.invalid))
    const misplaced = await run({ text: 'Where?', questions: [{ slot: 'start', stopIndex: 0, question: 'Where?', placeIds: ['p1'] }] })
    assert.ok('invalid' in misplaced && /stopIndex is only for a stop/.test(misplaced.invalid))
    const timedPlaces = await run({ text: 'When?', questions: [{ slot: 'time', question: 'When?', placeIds: ['p1'] }] })
    assert.ok('invalid' in timedPlaces && /time has no places/.test(timedPlaces.invalid))
  })

  it('takes up to nine questions, one per slot, and refuses ten', async () => {
    const stops = Array.from({ length: 8 }, (_, i) => ({ slot: 'stop', stopIndex: i, question: `Which stop ${i + 1}?`, placeIds: ['p1'] }))
    const start = { slot: 'start', question: 'Which start?', placeIds: ['p2'] }
    const nine = await run({ text: 'Choices.', questions: [start, ...stops] })
    assert.equal(cardOf(nine).questions.length, 9)
    const ten = await run({ text: 'Choices.', questions: [start, { slot: 'time', question: 'When?' }, ...stops] })
    assert.ok('invalid' in ten && /9/.test(ten.invalid))
  })

  it('refuses empty words and an id nobody handed out', async () => {
    assert.ok('invalid' in (await run({ text: ' ' })))
    const unknown = await run({ text: 'Which?', questions: [{ slot: 'destination', question: 'Which?', placeIds: ['p9'] }] })
    assert.ok('invalid' in unknown && /Unknown place id "p9"/.test(unknown.invalid))
  })
})
