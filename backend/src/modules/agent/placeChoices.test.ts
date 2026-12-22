// A whole conversation with the place choices card: start and destination on one card, then a stop on the way,
// then the trip card. A scripted model and fake providers: this proves what the code carries between turns,
// not what a real model does.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { LlmProvider } from '../../providers/llmProvider.js'
import { call, fakePlaces, fakeRoutes, memoryRunLog, memoryStore, place, scriptedLlm, silent } from './agent.fake.js'
import type { ChatReply, ChatRequest, KnownPlace } from './agent.schemas.js'
import { createAgentService } from './agent.service.js'

const clock = () => new Date('2026-12-21T17:35:40Z')
const byQuery: Record<string, ReturnType<typeof place>[]> = {
  'Signal Hill': [place('h1', 'Signal Hill', 47.57, -52.68), place('h2', 'Signal Hill Rd', 47.58, -52.69)],
  'Avalon Mall': [place('m1', 'Avalon Mall', 47.5578, -52.7391), place('m2', 'Avalon Mall Parking', 47.556, -52.74)],
}
const fuel = [place('f1', 'Irving', 47.56, -52.72), place('f2', 'Esso', 47.565, -52.7)]

/** The CONTEXT the model was given with the person's message. */
const contextOf = (req: Parameters<LlmProvider['reply']>[0]) => {
  const first = [...req.messages].reverse().find((m) => m.role === 'user')
  const text = first && 'content' in first ? String(first.content) : ''
  return JSON.parse(text.split('\n')[0].replace(/^CONTEXT /, ''))
}
const idFor = (req: Parameters<LlmProvider['reply']>[0], slot: string) =>
  contextOf(req).chosenPlaces.find((c: { slot: string }) => c.slot === slot)?.id ?? assert.fail(`no ${slot} picked`)

const known = (req: Parameters<LlmProvider['reply']>[0], name: string) =>
  contextOf(req).knownPlaces.find((p: { name: string }) => p.name === name)?.id ?? assert.fail(`${name} is not known`)

const trip = (req: Parameters<LlmProvider['reply']>[0], stop: string) => ({
  start: known(req, 'Signal Hill'),
  stops: [{ id: stop, kind: 'fuel' }],
  destination: known(req, 'Avalon Mall'),
})

describe('the place choices card across a conversation', () => {
  it('asks start and destination on one card, then a stop on the way, then the times, then shows the trip', async () => {
    const steps = [
      // Turn 1: both places are unclear, so both go on one card, start first.
      { toolCalls: [call('search_places', { query: 'Signal Hill', placeIs: 'name', slot: 'start' }), call('search_places', { query: 'Avalon Mall', placeIs: 'name', slot: 'destination' })] },
      { toolCalls: [call('ask_user', { questions: [
        { slot: 'destination', question: 'Which Avalon Mall?', placeIds: ['p3', 'p4'] },
        { slot: 'start', question: 'Which Signal Hill?', placeIds: ['p1', 'p2'] },
      ] })] },
      // Turn 2: the picks arrive as chosenPlaces; look for fuel along that route and ask which.
      (req: Parameters<LlmProvider['reply']>[0]) => ({
        toolCalls: [call('search_places', { query: 'gas station', placeIs: 'type', slot: 'stop', start: idFor(req, 'start'), destination: idFor(req, 'destination') })],
      }),
      // Four places came back with the message (p1 to p4), so the fuel found now is p5 and p6.
      { toolCalls: [call('ask_user', { questions: [{ slot: 'stop', stopIndex: 0, question: 'Which gas station?', placeIds: ['p5', 'p6'] }] })] },
      // Turn 3: every place is settled; a fuel stop has no exact time yet, so the trip times card comes next.
      // Only this message's pick is in chosenPlaces; the start and destination are known places by now.
      (req: Parameters<LlmProvider['reply']>[0]) => ({
        toolCalls: [call('ask_trip_times', trip(req, idFor(req, 'stop')))],
      }),
      // Turn 4: the times are confirmed, so the trip card.
      (req: Parameters<LlmProvider['reply']>[0]) => ({ toolCalls: [call('propose_trip', trip(req, known(req, 'Irving')))] }),
    ]
    const { llm, requests } = scriptedLlm(...steps)
    const { store, saved } = memoryStore()
    const { runLog, runs } = memoryRunLog()
    const provider = fakePlaces(async (req) => byQuery[req.text] ?? [], async () => fuel)
    const agent = createAgentService({ llm, store, log: silent, placeProvider: provider, routeProvider: fakeRoutes().provider, runLog, clock })

    let sent: KnownPlace[] = []
    const turn = async (message: string, extra: Partial<ChatRequest> = {}): Promise<ChatReply> => {
      const reply = await agent.chat('u1', {
        conversationId: '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10',
        message,
        location: { lat: 47.57, lng: -52.73 },
        now: '2026-12-21T14:05:00-03:30',
        ...(sent.length && { places: sent }),
        ...extra,
      })
      const ids = new Set(sent.map((p) => p.placeId))
      sent = [...sent, ...(reply.places ?? []).filter((p) => !ids.has(p.placeId))].slice(-10)
      return reply
    }

    const first = await turn('From Signal Hill to Avalon Mall')
    const card = first.parts.find((p) => p.type === 'place-choices')
    assert.ok(card?.type === 'place-choices')
    assert.deepEqual(card.questions.map((q) => [q.id, q.places.map((p) => p.placeId)]), [
      ['start', ['h1', 'h2']],
      ['destination', ['m1', 'm2']],
    ])
    assert.equal(runs.at(-1)?.outcome, 'asked')
    assert.match(saved.at(-1)?.content ?? '', /\(Asked: start: Signal Hill \/ Signal Hill Rd; destination: Avalon Mall \/ Avalon Mall Parking\)/)

    const second = await turn('Start: Signal Hill · Destination: Avalon Mall', {
      placeChoices: [{ slot: 'start', placeId: 'h1' }, { slot: 'destination', placeId: 'm1' }],
    })
    // The model saw the picks by their ids in this turn.
    const seen = contextOf(requests[2])
    const nameOf = (id: string) => seen.knownPlaces.find((p: { id: string }) => p.id === id)?.name
    assert.deepEqual(seen.chosenPlaces.map((c: { slot: string; id: string }) => [c.slot, nameOf(c.id)]), [
      ['start', 'Signal Hill'],
      ['destination', 'Avalon Mall'],
    ])
    const stopCard = second.parts.find((p) => p.type === 'place-choices')
    assert.ok(stopCard?.type === 'place-choices')
    assert.deepEqual(stopCard.questions.map((q) => [q.id, q.places.map((p) => p.placeId)]), [['stop-0', ['f1', 'f2']]])

    const third = await turn('Stop: Irving', { placeChoices: [{ slot: 'stop', stopIndex: 0, placeId: 'f1' }] })
    assert.ok(third.parts.some((p) => p.type === 'trip-times'))

    const fourth = await turn('Times confirmed', { tripTimes: { stops: [{ placeId: 'f1', minutes: 10 }], anchor: { type: 'leave', at: 'now' } } })
    const plan = fourth.parts.find((p) => p.type === 'trip-plan')
    assert.ok(plan?.type === 'trip-plan')
    assert.equal(plan.request.from.label, 'Signal Hill')
    assert.deepEqual(plan.request.stops.map((s) => [s.label, s.minutes]), [['Irving', 10]])
    assert.equal(plan.request.to.label, 'Avalon Mall')
  })
})
