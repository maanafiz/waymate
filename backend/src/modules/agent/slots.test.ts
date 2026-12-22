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
}

function run(steps: Parameters<typeof scriptedLlm>, extra: Partial<ChatRequest> = {}, address: string | null = '9 Elm Pl') {
  const searches: PlaceSearchRequest[] = []
  const provider = fakePlaces(async (req) => (searches.push(req), byQuery[req.text] ?? []), async () => [], async () => address)
  const routes = fakeRoutes()
  const { llm, requests } = scriptedLlm(...steps)
  const { store } = memoryStore()
  const { runLog } = memoryRunLog()
  const agent = createAgentService({ llm, store, log: silent, placeProvider: provider, routeProvider: routes.provider, runLog, clock })
  return { reply: agent.chat('u1', request(extra)), searches, routes: routes.requests, requests }
}

const plan = (reply: ChatReply) => {
  const part = reply.parts.find((p) => p.type === 'trip-plan')
  return part?.type === 'trip-plan' ? part.request : assert.fail('no trip card')
}
const herePoint = { label: '9 Elm Pl', ...here }

describe('"here" in every slot', () => {
  it('is the destination: a round trip back to where the person is', async () => {
    const { reply } = run([{ toolCalls: [call('propose_trip', { from: 'p1', to: 'here' })] }], { places: [mall] })
    const trip = plan(await reply)
    assert.equal(trip.from.label, 'Avalon Mall')
    assert.deepEqual(trip.to, herePoint)
  })

  it('is a stop on the way', async () => {
    const { reply, routes } = run([{ toolCalls: [call('propose_trip', { from: 'p1', stops: [{ id: 'here', minutes: 10 }], to: 'p2' })] }], {
      places: [mall, salonPlace],
    })
    const trip = plan(await reply)
    assert.deepEqual(trip.stops, [{ ...herePoint, minutes: 10 }])
    assert.deepEqual(routes[0].stops, [herePoint])
  })

  it('is the start and the end, with a stop between: "come back here"', async () => {
    const { reply } = run([{ toolCalls: [call('propose_trip', { from: 'here', stops: [{ id: 'p1', minutes: 30 }], to: 'here' })] }], { places: [mall] })
    const trip = plan(await reply)
    assert.equal(trip.from.gps, true)
    assert.deepEqual(trip.to, herePoint)
    assert.equal(trip.stops[0].label, 'Avalon Mall')
  })

  it('is refused in any slot without the person’s location', async () => {
    for (const args of [
      { from: 'here', to: 'p1' },
      { from: 'p1', stops: [{ id: 'here', minutes: 10 }], to: 'p1' },
      { from: 'p1', to: 'here' },
    ]) {
      const { reply, requests } = run([{ toolCalls: [call('propose_trip', args)] }, { text: 'Where are you?' }], { places: [mall], location: undefined })
      await reply
      const [result] = lastResults(requests[1].messages)
      assert.equal(result.isError, true)
      assert.match(String(result.output), /"here" cannot be used/)
    }
  })

  it('keeps a confirmed time for a "here" stop', async () => {
    const { reply } = run([{ toolCalls: [call('propose_trip', { from: 'p1', stops: [{ id: 'here' }], to: 'p2' })] }], {
      places: [mall, salonPlace],
      tripTimes: { stops: [{ placeId: 'here', minutes: 25 }], anchor: { type: 'leave', at: 'now' } },
    })
    assert.equal(plan(await reply).stops[0].minutes, 25)
  })
})

describe('a named place and a kind of place in each slot', () => {
  it('finds a named start around the person, then uses it', async () => {
    const { reply, searches } = run([
      { toolCalls: [call('search_places', { query: 'Avalon Mall' })] },
      { toolCalls: [call('propose_trip', { from: 'p1', to: 'here' })] },
    ])
    const trip = plan(await reply)
    assert.deepEqual(searches, [{ text: 'Avalon Mall', near: here }])
    assert.equal(trip.from.label, 'Avalon Mall')
  })

  it('finds a kind of place as the start', async () => {
    const { reply, searches } = run([
      { toolCalls: [call('search_places', { query: 'salon' })] },
      { toolCalls: [call('propose_trip', { from: 'p1', to: 'here' })] },
    ])
    const trip = plan(await reply)
    assert.deepEqual(searches, [{ text: 'salon', near: here }])
    assert.equal(trip.from.label, 'Salon A')
  })

  it('finds a named stop and a kind-of-place stop', async () => {
    const { reply, searches } = run([
      { toolCalls: [call('search_places', { query: 'Avalon Mall', near: 'here' }), call('search_places', { query: 'salon', near: 'here' })] },
      { toolCalls: [call('propose_trip', { from: 'here', stops: [{ id: 'p1', minutes: 30 }, { id: 'p2', minutes: 45 }], to: 'here' })] },
    ])
    const trip = plan(await reply)
    assert.equal(searches.length, 2)
    assert.deepEqual(trip.stops.map((s) => s.label), ['Avalon Mall', 'Salon A'])
  })
})

describe('Mirza’s examples', () => {
  it('a) "go to a salon, stop by Avalon Mall, from my current location"', async () => {
    const { reply, searches } = run([
      // Start: here. Destination: a kind of place, near the start. Then the named stop, near the start.
      { toolCalls: [call('search_places', { query: 'salon', near: 'here' })] },
      { toolCalls: [call('search_places', { query: 'Avalon Mall', near: 'here' })] },
      { toolCalls: [call('propose_trip', { from: 'here', stops: [{ id: 'p2', minutes: 30 }], to: 'p1' })] },
    ])
    const trip = plan(await reply)
    assert.deepEqual(searches, [
      { text: 'salon', near: here },
      { text: 'Avalon Mall', near: here },
    ])
    assert.equal(trip.from.gps, true)
    assert.deepEqual(trip.stops.map((s) => [s.label, s.minutes]), [['Avalon Mall', 30]])
    assert.equal(trip.to.label, 'Salon A')
  })

  it('b) "start from Avalon Mall, stop at 25 Wadland Crescent, then a salon": salons near the start, not the person', async () => {
    const { reply, searches } = run([
      { toolCalls: [call('search_places', { query: 'Avalon Mall' })] },
      { toolCalls: [call('search_places', { query: 'salon', near: 'p1' })] },
      { toolCalls: [call('search_places', { query: '25 Wadland Crescent', near: 'p1' })] },
      { toolCalls: [call('propose_trip', { from: 'p1', stops: [{ id: 'p3', minutes: 20 }], to: 'p2' })] },
    ])
    const trip = plan(await reply)
    const mallAt = { lat: 47.5578, lng: -52.7391 }
    assert.deepEqual(searches, [
      { text: 'Avalon Mall', near: here },
      { text: 'salon', near: mallAt },
      { text: '25 Wadland Crescent', near: mallAt },
    ])
    assert.equal(trip.from.label, 'Avalon Mall')
    assert.deepEqual(trip.stops.map((s) => [s.label, s.minutes]), [['25 Wadland Crescent', 20]])
    assert.equal(trip.to.label, 'Salon A')
  })
})
