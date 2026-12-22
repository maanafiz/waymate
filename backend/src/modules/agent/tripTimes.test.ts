// The trip times stage: when the card appears, what it holds, and the times propose_trip puts on the trip card.
// A scripted model and fake providers: no real model or Google.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { LlmProvider } from '../../providers/llmProvider.js'
import { call, fakePlaces, fakeRoutes, lastResults, memoryRunLog, memoryStore, scriptedLlm, silent } from './agent.fake.js'
import { remembered, withContext } from './agent.prompts.js'
import { chatReply, type ChatReply, type ChatRequest, type KnownPlace } from './agent.schemas.js'
import { createAgentService } from './agent.service.js'
import { clockAfter } from './localTime.js'
import { createPlaceRegistry } from './placeRegistry.js'
import { STOP_MINUTES } from './tools/estimateStopDuration.js'
import { TIMES_UNSETTLED, TODAY_ONLY } from './tripPlanning.js'

const known: KnownPlace[] = [
  { placeId: 'g1', name: 'Salon One', address: '10 Main St', lat: 47.56, lng: -52.74 },
  { placeId: 'g2', name: 'Avalon Mall', address: '48 Kenmount Rd', lat: 47.5578, lng: -52.7391 },
  { placeId: 'g3', name: 'Irving', address: '5 Topsail Rd', lat: 47.55, lng: -52.75 },
]
const here = { lat: 47.57, lng: -52.73 }
// 17:35:40 UTC is 14:05 in St. John's.
const clock = () => new Date('2026-12-21T17:35:40Z')
const request = (extra: Partial<ChatRequest> = {}): ChatRequest => ({
  conversationId: '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10',
  message: 'salon, stopping at the mall',
  location: here,
  places: known,
  now: '2026-12-21T14:05:00-03:30',
  ...extra,
})
// Salon is p1, Avalon Mall p2 and Irving p3: the client's places get ids in the order sent.
const trip = (args: object = {}) => ({ from: 'here', stops: [{ id: 'p2', kind: 'other' }], to: 'p1', ...args })
const mallFor = (minutes: number) => ({ stops: [{ id: 'p2', kind: 'other', minutes }] })

function setup(llm: LlmProvider, minutes = 20) {
  const { store, saved } = memoryStore()
  const { runLog, runs } = memoryRunLog()
  const routes = fakeRoutes(minutes)
  const agent = createAgentService({ llm, store, log: silent, placeProvider: fakePlaces(), routeProvider: routes.provider, runLog, clock })
  return { agent, saved, runs, routes }
}

/** One tool call, then the model's words if the tool did not end the turn. What came back, and the reply. */
async function one(name: string, args: object, extra: Partial<ChatRequest> = {}) {
  const { llm, requests } = scriptedLlm({ toolCalls: [call(name, args)] }, { text: 'ok' })
  const reply = await setup(llm).agent.chat('u1', request(extra))
  const result = requests[1] ? lastResults(requests[1].messages)[0] : undefined
  return { reply, result }
}

const card = (reply: ChatReply, type: string) => reply.parts.find((p) => p.type === type) as any

describe('the trip times card (ask_trip_times)', () => {
  it('fills in what the person said and estimates the rest, leaving now', async () => {
    const { reply } = await one('ask_trip_times', trip({ stops: [{ id: 'p2', kind: 'other', minutes: 60 }, { id: 'p3', kind: 'fuel' }] }))
    assert.deepEqual(reply.parts, [
      {
        type: 'trip-times',
        stops: [
          { placeId: 'g2', name: 'Avalon Mall', minutes: 60 },
          { placeId: 'g3', name: 'Irving', minutes: STOP_MINUTES.fuel },
        ],
        anchor: { type: 'leave', at: 'now' },
      },
    ])
    assert.ok(chatReply.safeParse(reply).success)
  })

  it('shows the arrive-by time they gave, and no departure', async () => {
    const { reply } = await one('ask_trip_times', trip({ arriveBy: '16:30' }))
    assert.deepEqual(card(reply, 'trip-times').anchor, { type: 'arriveBy', time: '16:30' })
  })

  it('leaves a time they did not say exactly for them to choose', async () => {
    for (const [about, anchor] of [
      ['arrive', { type: 'arriveBy', time: null }],
      ['leave', { type: 'leave', at: null }],
    ] as const) {
      const { reply } = await one('ask_trip_times', trip({ ...mallFor(30), vagueTime: { about, said: 'this afternoon' } }))
      assert.deepEqual(card(reply, 'trip-times').anchor, anchor)
      assert.deepEqual(card(reply, 'trip-times').stops, [{ placeId: 'g2', name: 'Avalon Mall', minutes: 30 }])
    }
  })

  it('is refused when every time is already settled', async () => {
    const { reply, result } = await one('ask_trip_times', trip(mallFor(30)))
    assert.match(String((result?.output as { error: string }).error), /already settled/)
    assert.deepEqual(reply.parts, [{ type: 'text', text: 'ok' }])
  })

  it('is logged as a question to the person', async () => {
    const { llm } = scriptedLlm({ toolCalls: [call('ask_trip_times', trip())] })
    const { agent, runs, saved } = setup(llm)
    await agent.chat('u1', request())
    assert.equal(runs[0].outcome, 'asked')
    assert.equal(saved[1].content, '(Trip times asked: Avalon Mall 15 min; leave now)')
  })
})

describe('the times on the trip card (propose_trip)', () => {
  it('is refused while a stop has no exact time, or a time is not exact', async () => {
    for (const args of [trip(), trip({ ...mallFor(30), vagueTime: { about: 'arrive', said: 'around 4' } })]) {
      const { reply, result } = await one('propose_trip', args)
      assert.equal((result?.output as { error: string }).error, TIMES_UNSETTLED)
      assert.deepEqual(reply.parts.map((p) => p.type), ['text'])
    }
  })

  it('leaves now when no time was mentioned, and saves the stop times with the trip', async () => {
    const { reply } = await one('propose_trip', trip(mallFor(30)))
    const plan = card(reply, 'trip-plan')
    assert.deepEqual(plan.request.stops, [{ label: 'Avalon Mall', lat: 47.5578, lng: -52.7391, minutes: 30 }])
    assert.equal(plan.departAt, undefined)
    // 14:05 + 20 min driving + 30 min at the mall.
    assert.deepEqual(plan.arrival, { at: '2026-12-21T14:55:00-03:30', stopMinutes: 30 })
  })

  it('works back from an arrive-by time to the latest it can leave', async () => {
    const plan = card((await one('propose_trip', trip({ ...mallFor(30), arriveBy: '16:30' }))).reply, 'trip-plan')
    assert.equal(plan.request.arriveBy, '16:30')
    assert.equal(plan.departAt, '2026-12-21T15:40:00-03:30')
    assert.deepEqual(plan.arrival, { at: '2026-12-21T16:30:00-03:30', stopMinutes: 30, leaveBy: '2026-12-21T15:40:00-03:30', spareMinutes: 95 })
  })

  it('says how late leaving now is, when it is already too late to leave by then', async () => {
    const plan = card((await one('propose_trip', trip({ ...mallFor(30), arriveBy: '14:30' }))).reply, 'trip-plan')
    assert.equal(plan.departAt, undefined)
    assert.deepEqual(plan.arrival, { at: '2026-12-21T14:55:00-03:30', stopMinutes: 30, leaveBy: '2026-12-21T13:40:00-03:30', lateMinutes: 25 })
  })

  it('leaves at the time they gave, and checks an arrive-by time against it', async () => {
    const plan = card((await one('propose_trip', trip({ ...mallFor(30), leaveAt: '15:00', arriveBy: '15:45' }))).reply, 'trip-plan')
    assert.equal(plan.departAt, '2026-12-21T15:00:00-03:30')
    assert.deepEqual(plan.arrival, {
      at: '2026-12-21T15:50:00-03:30',
      stopMinutes: 30,
      leaveAt: '2026-12-21T15:00:00-03:30',
      lateMinutes: 5,
    })
  })

  it('turns times from now into clock times in code', async () => {
    const leaving = card((await one('propose_trip', trip({ ...mallFor(30), leaveInMinutes: 30 }))).reply, 'trip-plan')
    assert.equal(leaving.departAt, '2026-12-21T14:35:00-03:30')
    const arriving = card((await one('propose_trip', trip({ ...mallFor(0), arriveInMinutes: 25 }))).reply, 'trip-plan')
    assert.equal(arriving.request.arriveBy, '14:30')
    assert.equal(clockAfter(clock(), -210, 0), '14:05')
    assert.equal(clockAfter(new Date('2026-12-22T03:20:00Z'), -210, 30), '00:20')
  })

  it('cannot turn a time from now into a clock time without the person\'s clock, so asks', async () => {
    const { result } = await one('propose_trip', trip({ ...mallFor(30), leaveInMinutes: 30 }), { now: undefined })
    assert.equal((result?.output as { error: string }).error, TIMES_UNSETTLED)
  })

  it('plans for today only', async () => {
    for (const name of ['propose_trip', 'ask_trip_times', 'compute_route']) {
      const { result } = await one(name, trip({ ...mallFor(30), leaveAt: '09:00', day: 'other' }))
      assert.equal((result?.output as { error: string }).error, TODAY_ONLY, name)
    }
  })

  it('takes the times on the confirmed card over the model\'s, and keeps the minutes out of the route lookup', async () => {
    const { llm } = scriptedLlm({ toolCalls: [call('propose_trip', trip({ ...mallFor(5), leaveAt: '15:00' }))] })
    const { agent, routes } = setup(llm)
    const reply = await agent.chat('u1', request({ tripTimes: { stops: [{ placeId: 'g2', minutes: 45 }], anchor: { type: 'leave', at: 'now' } } }))
    const plan = card(reply, 'trip-plan')
    assert.equal(plan.request.stops[0].minutes, 45)
    assert.equal(plan.departAt, undefined)
    assert.equal(plan.arrival.at, '2026-12-21T15:10:00-03:30')
    assert.equal('minutes' in routes.requests[0].stops[0], false)
  })
})

describe('the times in what the model sees and what is kept', () => {
  it('puts the confirmed times in the context line, by the ids the model knows', () => {
    const places = createPlaceRegistry(here, known)
    const text = withContext('Times confirmed', places, undefined, { stops: [{ placeId: 'g2', minutes: 45 }, { placeId: 'nope', minutes: 5 }], anchor: { type: 'arriveBy', time: '16:30' } })
    assert.match(text, /"confirmedTimes":\{"stops":\[\{"id":"p2","minutes":45\}\],"time":\{"type":"arriveBy","time":"16:30"\}\}/)
  })

  it('remembers the times shown on each card', () => {
    assert.equal(
      remembered([{ type: 'trip-times', stops: [{ placeId: 'g2', name: 'Avalon Mall', minutes: 60 }], anchor: { type: 'arriveBy', time: null } }]),
      '(Trip times asked: Avalon Mall 60 min; arrival time to choose)',
    )
  })
})

describe('a conversation through the times stage', () => {
  it('skips the card when every time was said, shows it for what is missing, and keeps confirmed times after a change', async () => {
    // Turn 1: everything said exactly, so straight to the trip card.
    const said = scriptedLlm({ toolCalls: [call('propose_trip', trip({ ...mallFor(30), arriveBy: '16:30' }))] })
    assert.deepEqual((await setup(said.llm).agent.chat('u1', request())).parts.map((p) => p.type), ['trip-plan'])

    // Turn 1 again, but "around 4": the card, with the mall time they gave.
    const vague = scriptedLlm(
      { toolCalls: [call('propose_trip', trip({ ...mallFor(30), vagueTime: { about: 'arrive', said: 'around 4' } }))] },
      { toolCalls: [call('ask_trip_times', trip({ ...mallFor(30), vagueTime: { about: 'arrive', said: 'around 4' } }))] },
    )
    const asked = await setup(vague.llm).agent.chat('u1', request())
    assert.match(JSON.stringify(lastResults(vague.requests[1].messages)[0].output), /ask_trip_times/)
    assert.deepEqual(card(asked, 'trip-times'), {
      type: 'trip-times',
      stops: [{ placeId: 'g2', name: 'Avalon Mall', minutes: 30 }],
      anchor: { type: 'arriveBy', time: null },
    })

    // Turn 2: the card is confirmed. The model passes no times; the confirmed ones are used.
    const confirm = scriptedLlm({ toolCalls: [call('propose_trip', trip())] })
    const confirmed = await setup(confirm.llm).agent.chat(
      'u1',
      request({ message: 'Times confirmed', tripTimes: { stops: [{ placeId: 'g2', minutes: 40 }], anchor: { type: 'arriveBy', time: '16:00' } } }),
    )
    assert.equal(card(confirmed, 'trip-plan').request.stops[0].minutes, 40)
    assert.equal(card(confirmed, 'trip-plan').request.arriveBy, '16:00')

    // Turn 3: a stop is added. The model passes the mall's 40 minutes from the conversation; only Irving is missing.
    const change = scriptedLlm(
      { toolCalls: [call('propose_trip', trip({ stops: [{ id: 'p2', kind: 'other', minutes: 40 }, { id: 'p3', kind: 'fuel' }], arriveBy: '16:00' }))] },
      { toolCalls: [call('ask_trip_times', trip({ stops: [{ id: 'p2', kind: 'other', minutes: 40 }, { id: 'p3', kind: 'fuel' }], arriveBy: '16:00' }))] },
    )
    const again = await setup(change.llm).agent.chat('u1', request({ message: 'add a gas stop' }))
    assert.deepEqual(card(again, 'trip-times'), {
      type: 'trip-times',
      stops: [
        { placeId: 'g2', name: 'Avalon Mall', minutes: 40 },
        { placeId: 'g3', name: 'Irving', minutes: STOP_MINUTES.fuel },
      ],
      anchor: { type: 'arriveBy', time: '16:00' },
    })
  })
})
