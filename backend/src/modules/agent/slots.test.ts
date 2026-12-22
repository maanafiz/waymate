// The trip's slots (start, stops, destination) with each kind of input: "here", a named place, a kind of place.
// A scripted model drives the tools; these prove what the code allows and where it searches, not what a real model does.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PlaceSearchRequest } from '../../shared/schemas.js'
import { call, fakePlaces, fakeRoutes, lastResults, memoryRunLog, memoryStore, place, scriptedLlm, silent } from './agent.fake.js'
import type { ChatReply, ChatRequest, KnownPlace } from './agent.schemas.js'
import { createAgentService } from './agent.service.js'

const here = { lat: 47.57, lng: -52.73 }
const mall: KnownPlace = { placeId: 'g1', name: 'Avalon Mall', address: '48 Kenmount Rd', lat: 47.5578, lng: -52.7391 }
const salonPlace: KnownPlace = { placeId: 'g2', name: 'Salon A', address: '2 Topsail Rd', lat: 47.55, lng: -52.75 }
const clock = () => new Date('2026-12-21T17:35:40Z')
const request = (extra: Partial<ChatRequest> = {}): ChatRequest => ({
  conversationId: '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10',
  message: 'plan a trip',
  location: here,
  now: '2026-12-21T14:05:00-03:30',
  ...extra,
})

/** The search answers by what was asked for. */
const byQuery: Record<string, ReturnType<typeof place>[]> = {
  'Avalon Mall': [place('m1', 'Avalon Mall', 47.5578, -52.7391)],
  salon: [place('s1', 'Salon A', 47.55, -52.75)],
  '25 Wadland Crescent': [place('w1', '25 Wadland Crescent', 47.53, -52.76)],
  'gas station': [place('f1', 'Irving', 47.556, -52.745)],
}

function run(steps: Parameters<typeof scriptedLlm>, extra: Partial<ChatRequest> = {}, address: string | null = '9 Elm Pl') {
  const searches: PlaceSearchRequest[] = []
  const along: { text: string; path: unknown[] }[] = []
  const provider = fakePlaces(
    async (req) => (searches.push(req), byQuery[req.text] ?? []),
    async (req) => (along.push({ text: req.text, path: req.path }), byQuery[req.text] ?? []),
    async () => address,
  )
  const routes = fakeRoutes()
  const { llm, requests } = scriptedLlm(...steps)
  const { store } = memoryStore()
  const { runLog } = memoryRunLog()
  const agent = createAgentService({ llm, store, log: silent, placeProvider: provider, routeProvider: routes.provider, runLog, clock })
  return { reply: agent.chat('u1', request(extra)), searches, along, routes: routes.requests, requests }
}

const plan = (reply: ChatReply) => {
  const part = reply.parts.find((p) => p.type === 'trip-plan')
  return part?.type === 'trip-plan' ? part.request : assert.fail('no trip card')
}
const herePoint = { label: '9 Elm Pl', ...here }

describe('"here" in every slot', () => {
  it('is the destination: a round trip back to where the person is', async () => {
    const { reply } = run([{ toolCalls: [call('propose_trip', { start: 'p1', destination: 'here' })] }], { places: [mall] })
    const trip = plan(await reply)
    assert.equal(trip.from.label, 'Avalon Mall')
    assert.deepEqual(trip.to, herePoint)
  })

  it('is a stop on the way', async () => {
    const { reply, routes } = run([{ toolCalls: [call('propose_trip', { start: 'p1', stops: [{ id: 'here', minutes: 10 }], destination: 'p2' })] }], {
      places: [mall, salonPlace],
    })
    const trip = plan(await reply)
    assert.deepEqual(trip.stops, [{ ...herePoint, minutes: 10 }])
    assert.deepEqual(routes[0].stops, [herePoint])
  })

  it('is the start and the end, with a stop between: "come back here"', async () => {
    const { reply } = run([{ toolCalls: [call('propose_trip', { start: 'here', stops: [{ id: 'p1', minutes: 30 }], destination: 'here' })] }], { places: [mall] })
    const trip = plan(await reply)
    assert.equal(trip.from.gps, true)
    assert.deepEqual(trip.to, herePoint)
    assert.equal(trip.stops[0].label, 'Avalon Mall')
  })

  it('is refused in any slot without the person’s location', async () => {
    for (const args of [
      { start: 'here', destination: 'p1' },
      { start: 'p1', stops: [{ id: 'here', minutes: 10 }], destination: 'p1' },
      { start: 'p1', destination: 'here' },
    ]) {
      const { reply, requests } = run([{ toolCalls: [call('propose_trip', args)] }, { text: 'Where are you?' }], { places: [mall], location: undefined })
      await reply
      const [result] = lastResults(requests[1].messages)
      assert.equal(result.isError, true)
      assert.match(String(result.output), /"here" cannot be used/)
    }
  })

  it('keeps a confirmed time for a "here" stop', async () => {
    const { reply } = run([{ toolCalls: [call('propose_trip', { start: 'p1', stops: [{ id: 'here' }], destination: 'p2' })] }], {
      places: [mall, salonPlace],
      tripTimes: { stops: [{ placeId: 'here', minutes: 25 }], anchor: { type: 'leave', at: 'now' } },
    })
    assert.equal(plan(await reply).stops[0].minutes, 25)
  })
})

describe('a named place and a kind of place in each slot', () => {
  it('finds a named start around the person, then uses it', async () => {
    const { reply, searches } = run([
      { toolCalls: [call('search_places', { query: 'Avalon Mall', placeIs: 'name', slot: 'start' })] },
      { toolCalls: [call('propose_trip', { start: 'p1', destination: 'here' })] },
    ])
    const trip = plan(await reply)
    assert.deepEqual(searches, [{ text: 'Avalon Mall', near: here }])
    assert.equal(trip.from.label, 'Avalon Mall')
  })

  it('finds a kind of place as the start, around the person', async () => {
    const { reply, searches } = run([
      { toolCalls: [call('search_places', { query: 'salon', placeIs: 'type', slot: 'start' })] },
      { toolCalls: [call('propose_trip', { start: 'p1', destination: 'here' })] },
    ])
    const trip = plan(await reply)
    assert.deepEqual(searches, [{ text: 'salon', near: here }])
    assert.equal(trip.from.label, 'Salon A')
  })

  it('finds a named stop around the person and a kind-of-place stop along the route', async () => {
    const { reply, searches, along } = run(
      [
        { toolCalls: [call('search_places', { query: 'Avalon Mall', placeIs: 'name', slot: 'stop' })] },
        { toolCalls: [call('search_places', { query: 'gas station', placeIs: 'type', slot: 'stop', start: 'here', destination: 'p1' })] },
        { toolCalls: [call('propose_trip', { start: 'here', stops: [{ id: 'p2', minutes: 30 }, { id: 'p3', minutes: 10 }], destination: 'p1' })] },
      ],
      { places: [salonPlace] },
    )
    const trip = plan(await reply)
    assert.deepEqual(searches, [{ text: 'Avalon Mall', near: here }])
    assert.deepEqual(along, [{ text: 'gas station', path: [here, { lat: 47.55, lng: -52.75 }] }])
    assert.deepEqual(trip.stops.map((s) => s.label), ['Avalon Mall', 'Irving'])
  })
})

describe('scripted conversations', () => {
  it('a) no GPS, "take me to Avalon Mall": searched in the default area, then asks where they start', async () => {
    const { reply, searches, requests } = run(
      [{ toolCalls: [call('search_places', { query: 'Avalon Mall', placeIs: 'name', slot: 'destination' })] }, { text: 'Where are you starting from?' }],
      { location: undefined, message: 'take me to Avalon Mall' },
    )
    assert.deepEqual((await reply).parts, [{ type: 'text', text: 'Where are you starting from?' }])
    assert.deepEqual(searches, [{ text: 'Avalon Mall', near: { lat: 47.5615, lng: -52.7126 } }])
    const [result] = lastResults(requests[1].messages)
    assert.equal((result.output as { searchedNear: string }).searchedNear, "St. John's (default area: the person's location is not available)")
    assert.match(requests[0].messages[0].role === 'user' ? requests[0].messages[0].content : '', /"startLocation":"not available"/)
  })

  it('b) "start from Avalon Mall, then a salon, stop for gas": the salon around the start, gas along the route', async () => {
    const { reply, searches, along } = run([
      { toolCalls: [call('search_places', { query: 'Avalon Mall', placeIs: 'name', slot: 'start' })] },
      { toolCalls: [call('search_places', { query: 'salon', placeIs: 'type', slot: 'destination', start: 'p1' })] },
      { toolCalls: [call('search_places', { query: 'gas station', placeIs: 'type', slot: 'stop', start: 'p1', destination: 'p2' })] },
      { toolCalls: [call('propose_trip', { start: 'p1', stops: [{ id: 'p3', kind: 'fuel', minutes: 10 }], destination: 'p2' })] },
    ], { message: 'start from Avalon Mall, then a salon, stop for gas' })
    const trip = plan(await reply)
    const mallAt = { lat: 47.5578, lng: -52.7391 }
    assert.deepEqual(searches, [
      { text: 'Avalon Mall', near: here },
      { text: 'salon', near: mallAt },
    ])
    assert.deepEqual(along, [{ text: 'gas station', path: [mallAt, { lat: 47.55, lng: -52.75 }] }])
    assert.equal(trip.from.label, 'Avalon Mall')
    assert.deepEqual(trip.stops.map((s) => [s.label, s.minutes]), [['Irving', 10]])
    assert.equal(trip.to.label, 'Salon A')
  })

  it('a named stop is searched around the person, even with a start elsewhere', async () => {
    const { reply, searches } = run([
      { toolCalls: [call('search_places', { query: 'Avalon Mall', placeIs: 'name', slot: 'start' })] },
      { toolCalls: [call('search_places', { query: 'salon', placeIs: 'type', slot: 'destination', start: 'p1' })] },
      { toolCalls: [call('search_places', { query: '25 Wadland Crescent', placeIs: 'name', slot: 'stop' })] },
      { toolCalls: [call('propose_trip', { start: 'p1', stops: [{ id: 'p3', minutes: 20 }], destination: 'p2' })] },
    ])
    const trip = plan(await reply)
    assert.deepEqual(searches[2], { text: '25 Wadland Crescent', near: here })
    assert.deepEqual(trip.stops.map((s) => [s.label, s.minutes]), [['25 Wadland Crescent', 20]])
  })
})
