// Trip planning (tripPlanning.ts) through the route, arrival and trip-card tools, with a scripted model and a fake route provider.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { NoRouteError, UpstreamError } from '../../core/errors.js'
import type { LlmProvider, LlmReply } from '../../providers/llmProvider.js'
import type { PlaceProvider } from '../../providers/placeProvider.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import { call, fakePlaces, fakeRoutes, lastResults, memoryRunLog, memoryStore, place, scriptedLlm, silent } from './agent.fake.js'
import { chatReply, type ChatRequest, type KnownPlace } from './agent.schemas.js'
import { createAgentService } from './agent.service.js'
import { defaultAreaAt } from './searchArea.js'
import { minutesUntil, offsetMinutes } from './localTime.js'
import { STOP_MINUTES } from './stopEstimates.js'

const known: KnownPlace[] = [
  { placeId: 'g1', name: 'Avalon Mall', address: '48 Kenmount Rd', lat: 47.5578, lng: -52.7391 },
  { placeId: 'g2', name: 'Jumping Bean', address: '1 Water St', lat: 47.56, lng: -52.71 },
]
const here = { lat: 47.57, lng: -52.73 }
// 17:35:40 UTC is 14:05 in St. John's.
const clock = () => new Date('2026-12-21T17:35:40Z')
const now = '2026-12-21T14:05:00-03:30'
const request = (extra: Partial<ChatRequest> = {}): ChatRequest => ({
  conversationId: '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10',
  message: 'mall with a coffee on the way',
  location: here,
  places: known,
  now,
  ...extra,
})
const coffeeStop = [{ id: 'p2', kind: 'coffee' }]
const route = (args: object = {}) => call('compute_route', { start: 'here', stops: coffeeStop, destination: 'p1', ...args })
// A card needs every stop's time, so this one says how long the coffee stop is.
const propose = (args: object = {}) => call('propose_trip', { start: 'here', stops: [{ id: 'p2', kind: 'coffee', minutes: 15 }], destination: 'p1', ...args })

function setup(llm: LlmProvider, routes: RouteProvider = fakeRoutes().provider, at = clock) {
  const { store, saved } = memoryStore()
  const { runLog } = memoryRunLog()
  const agent = createAgentService({ llm, store, log: silent, placeProvider: fakePlaces(), routeProvider: routes, runLog, clock: at })
  return { agent, saved }
}

/** Runs one compute_route call and returns what the model was told. */
async function routeOutput(args: object, extra: Partial<ChatRequest> = {}, minutes = 20, at = clock) {
  const { llm, requests } = scriptedLlm({ toolCalls: [route(args)] }, { text: 'ok' })
  await setup(llm, fakeRoutes(minutes).provider, at).agent.chat('u1', request(extra))
  return lastResults(requests[1].messages)[0].output as Record<string, unknown>
}

describe('local time', () => {
  it('reads the offset of the client’s time', () => {
    assert.equal(offsetMinutes('2026-12-21T14:05:00-03:30'), -210)
    assert.equal(offsetMinutes('2026-12-21T14:05:00+05:45'), 345)
    assert.equal(offsetMinutes('2026-12-21T14:05:00Z'), 0)
  })

  it('finds the next HH:mm within 12 hours, past midnight too', () => {
    const at = clock()
    assert.equal(minutesUntil('16:30', at, -210), 145)
    assert.equal(minutesUntil('14:05', at, -210), 0)
    assert.equal(minutesUntil('02:05', at, -210), 720)
    assert.equal(minutesUntil('02:06', at, -210), null)
    assert.equal(minutesUntil('14:00', at, -210), null)
  })
})

describe('route tools', () => {
  it('keeps the stop estimates in code, not as a tool', async () => {
    assert.deepEqual(STOP_MINUTES, { fuel: 10, coffee: 15, pharmacy: 10, grocery: 25, food: 30, other: 15 })
    const { llm, requests } = scriptedLlm({ text: 'ok' })
    await setup(llm).agent.chat('u1', request())
    assert.ok(!requests[0].tools?.some((t) => t.name === 'estimate_stop_duration'))
  })

  it('adds the drive and the stops and says how much time is spare', async () => {
    assert.deepEqual(await routeOutput({ arriveBy: '16:30' }), {
      driveMinutes: 20,
      stopMinutes: 15,
      totalMinutes: 35,
      km: 20,
      legs: [
        { to: 'Jumping Bean', km: 10, minutes: 10 },
        { to: 'Avalon Mall', km: 10, minutes: 10 },
      ],
      stops: [{ name: 'Jumping Bean', minutes: 15, isEstimate: true }],
      // An arrive-by time and no departure: the latest it can leave, and the time to spare before then.
      leave: 'by 15:55',
      arrival: '16:30',
      spareMinutes: 110,
    })
  })

  it('arrives from leaving now when no time was mentioned', async () => {
    const output = await routeOutput({})
    assert.equal(output.leave, 'now')
    assert.equal(output.arrival, '14:40')
    assert.equal(output.spareMinutes, undefined)
  })

  it('says how late the person would be', async () => {
    const output = await routeOutput({ arriveBy: '14:30' })
    assert.equal(output.lateMinutes, 10)
    assert.equal(output.spareMinutes, undefined)
  })

  it('takes the person’s own stop length over the estimate', async () => {
    const output = await routeOutput({ stops: [{ id: 'p2', minutes: 45 }] })
    assert.equal(output.stopMinutes, 45)
    assert.deepEqual(output.stops, [{ name: 'Jumping Bean', minutes: 45, isEstimate: false }])
  })

  it('counts across midnight', async () => {
    const late = () => new Date('2026-12-22T03:20:00Z') // 23:50 on the 21st in St. John's
    const output = await routeOutput({ arriveBy: '00:40' }, {}, 20, late)
    assert.equal(output.leave, 'by 00:05 on 2026-12-22')
    assert.equal(output.arrival, '00:40 on 2026-12-22')
    assert.equal(output.spareMinutes, 15)
  })

  it('says the time has passed instead of counting to tomorrow', async () => {
    const output = await routeOutput({ arriveBy: '09:00' })
    assert.match(String(output.problem), /passed/)
    assert.equal(output.spareMinutes, undefined)
  })

  it('gives no arrival time without the person’s local time', async () => {
    const output = await routeOutput({ arriveBy: '16:30' }, { now: undefined })
    assert.match(String(output.arrival), /Unknown/)
    assert.equal(output.spareMinutes, undefined)
  })

  it('shows a checked trip card, computes the route once and saves nothing but words', async () => {
    const routes = fakeRoutes()
    const { llm, requests } = scriptedLlm({ toolCalls: [route({ arriveBy: '16:30' })] }, { toolCalls: [propose({ arriveBy: '16:30' })] })
    const { agent, saved } = setup(llm, routes.provider)
    const status: string[] = []
    const destinations: KnownPlace[] = []
    const reply = await agent.chat('u1', request(), { onStatus: (s) => status.push(s), onRoute: (p) => destinations.push(p) })

    assert.equal(requests.length, 2)
    assert.equal(routes.requests.length, 1)
    assert.deepEqual(reply.parts, [
      {
        type: 'trip-plan',
        request: {
          from: { label: 'Current location', ...here, gps: true },
          stops: [{ label: 'Jumping Bean', lat: 47.56, lng: -52.71, minutes: 15 }],
          to: { label: 'Avalon Mall', lat: 47.5578, lng: -52.7391 },
          arriveBy: '16:30',
        },
        departAt: '2026-12-21T15:55:00-03:30',
        arrival: { at: '2026-12-21T16:30:00-03:30', stopMinutes: 15, leaveBy: '2026-12-21T15:55:00-03:30', spareMinutes: 110 },
      },
    ])
    assert.ok(chatReply.safeParse(reply).success)
    assert.deepEqual(status, ['Working out the route…', 'Checking the trip…'])
    assert.equal(destinations.at(-1)?.placeId, 'g1')
    assert.equal(saved[1].content, '(Trip shown: from Current location to Avalon Mall, stopping at Jumping Bean (15 min), leaving 15:55, to arrive by 16:30)')
  })

  it('shows the card without the check when the route service fails, and asks for no route without local time', async () => {
    const down = fakeRoutes(20, () => new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true))
    const first = scriptedLlm({ toolCalls: [propose()] })
    const reply = await setup(first.llm, down.provider).agent.chat('u1', request())
    assert.equal(reply.parts[0].type === 'trip-plan' && reply.parts[0].arrival, undefined)

    const routes = fakeRoutes()
    const second = scriptedLlm({ toolCalls: [propose()] })
    const noClock = await setup(second.llm, routes.provider).agent.chat('u1', request({ now: undefined }))
    assert.equal(noClock.parts[0].type, 'trip-plan')
    assert.equal(routes.requests.length, 0)
  })

  it('shows no card when there is no route or the arrive-by time has passed', async () => {
    for (const [routes, args, expected] of [
      [fakeRoutes(20, () => new NoRouteError()), {}, /No driving route/],
      [fakeRoutes(), { arriveBy: '09:00' }, /passed/],
    ] as const) {
      const { llm, requests } = scriptedLlm({ toolCalls: [propose(args)] }, { text: 'Which time do you mean?' })
      const reply = await setup(llm, routes.provider).agent.chat('u1', request())
      assert.match(JSON.stringify(lastResults(requests[1].messages)[0].output), expected)
      assert.deepEqual(reply.parts.map((p) => p.type), ['text'])
    }
  })

  it('reports the destination when the turn fails after a route', async () => {
    const boom: Partial<LlmReply> | (() => never) = () => {
      throw new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true)
    }
    const { llm } = scriptedLlm({ toolCalls: [route()] }, boom)
    const destinations: KnownPlace[] = []
    await assert.rejects(setup(llm).agent.chat('u1', request(), { onRoute: (p) => destinations.push(p) }), UpstreamError)
    assert.deepEqual(destinations, [known[0]])
  })
})

describe('the name of where the person is', () => {
  async function turn(addressAt: PlaceProvider['addressAt']) {
    const { llm, requests } = scriptedLlm({ toolCalls: [propose()] })
    const { store, saved } = memoryStore()
    const provider = fakePlaces(undefined, undefined, addressAt)
    const agent = createAgentService({ llm, store, log: silent, placeProvider: provider, routeProvider: fakeRoutes().provider, runLog: memoryRunLog().runLog, clock })
    const reply = await agent.chat('u1', request())
    const card = reply.parts.find((p) => p.type === 'trip-plan')
    return { from: card?.request.from, asked: requests[0].messages.at(-1), saved }
  }

  it('uses the street address for the start, the model and the history', async () => {
    const positions: unknown[] = []
    const { from, asked, saved } = await turn(async (position) => (positions.push(position), '48 Kenmount Rd'))

    assert.deepEqual(positions, [here])
    assert.deepEqual(from, { label: '48 Kenmount Rd', ...here, gps: true })
    assert.match(asked?.role === 'user' ? asked.content : '', /"startLocation":"available: 48 Kenmount Rd"/)
    assert.match(saved[1].content, /^\(Trip shown: from 48 Kenmount Rd to Avalon Mall/)
  })

  it('still answers when the address cannot be found', async () => {
    const { from, asked } = await turn(async () => null)

    assert.equal(from?.label, 'Current location')
    assert.match(asked?.role === 'user' ? asked.content : '', /"startLocation":"available"/)
  })
})

describe('search_places', () => {
  const fuel = [place('g3', 'Irving'), { ...place('g4', 'Esso'), wheelchairParking: true }]
  const mall = { lat: 47.5578, lng: -52.7391 }
  const stJohns = { lat: 47.5615, lng: -52.7126 }
  const DEFAULT = "St. John's (default area: the person's location is not available)"
  const noGps = { location: undefined }

  /** Runs one search call and returns what the model was told, what the providers were asked and the reply. */
  async function searchOutput(args: object, extra: Partial<ChatRequest> = {}) {
    const asked: { near: unknown[]; along: unknown[] } = { near: [], along: [] }
    const provider: PlaceProvider = fakePlaces(
      async (req) => (asked.near.push(req), fuel),
      async (req) => (asked.along.push(req), fuel),
    )
    const routes = fakeRoutes()
    const { llm, requests } = scriptedLlm({ toolCalls: [call('search_places', { query: 'fuel', ...args })] }, { text: 'ok' })
    const { store } = memoryStore()
    const { runLog } = memoryRunLog()
    const agent = createAgentService({ llm, store, log: silent, placeProvider: provider, routeProvider: routes.provider, runLog, clock })
    const destinations: KnownPlace[] = []
    const reply = await agent.chat('u1', request(extra), { onRoute: (p) => destinations.push(p) })
    const result = lastResults(requests[1].messages)[0]
    return { output: result.output as Record<string, unknown>, result, asked, routes: routes.requests, reply, destinations }
  }

  describe('a name, in any slot, is searched around the person’s area', () => {
    for (const slot of ['start', 'destination', 'stop']) {
      it(`${slot}, with a location: around the person`, async () => {
        const { output, asked, routes } = await searchOutput({ placeIs: 'name', slot, start: 'p1', destination: 'p2' })
        assert.deepEqual(asked, { near: [{ text: 'fuel', near: here }], along: [] })
        assert.equal(routes.length, 0)
        assert.equal(output.searchedNear, 'the person')
      })
      it(`${slot}, without a location: around the default area`, async () => {
        const { output, asked } = await searchOutput({ placeIs: 'name', slot }, noGps)
        assert.deepEqual(asked, { near: [{ text: 'fuel', near: stJohns }], along: [] })
        assert.equal(output.searchedNear, DEFAULT)
      })
    }
  })

  it('a type for the start: around the person, else the default area', async () => {
    const withGps = await searchOutput({ placeIs: 'type', slot: 'start' })
    assert.deepEqual(withGps.asked.near, [{ text: 'fuel', near: here }])
    assert.equal(withGps.output.searchedNear, 'the person')
    const without = await searchOutput({ placeIs: 'type', slot: 'start' }, noGps)
    assert.deepEqual(without.asked.near, [{ text: 'fuel', near: stJohns }])
    assert.equal(without.output.searchedNear, DEFAULT)
  })

  it('a type for the destination: around the start, given as an id, with or without a location', async () => {
    for (const extra of [{}, noGps]) {
      const { output, asked } = await searchOutput({ placeIs: 'type', slot: 'destination', start: 'p1' }, extra)
      assert.deepEqual(asked, { near: [{ text: 'fuel', near: mall }], along: [] })
      assert.equal(output.searchedNear, 'Avalon Mall')
    }
  })

  it('a type for the destination: around the person for start "here"', async () => {
    const { output, asked } = await searchOutput({ placeIs: 'type', slot: 'destination', start: 'here' })
    assert.deepEqual(asked.near, [{ text: 'fuel', near: here }])
    assert.equal(output.searchedNear, 'the person')
  })

  it('a type for the destination without a start is refused, saying what to do', async () => {
    for (const extra of [{}, noGps]) {
      const { result, asked } = await searchOutput({ placeIs: 'type', slot: 'destination' }, extra)
      assert.equal(result.isError, true)
      assert.match(String(result.output), /settle the start first, then pass its id as start/)
      assert.deepEqual(asked, { near: [], along: [] })
    }
  })

  it('a type for a stop: along the route from the start to the destination', async () => {
    const { output, asked, routes, destinations } = await searchOutput({ placeIs: 'type', slot: 'stop', start: 'here', destination: 'p1' })
    assert.equal(routes.length, 1)
    assert.equal(asked.near.length, 0)
    assert.deepEqual(asked.along, [{ text: 'fuel', path: [here, mall], near: { label: 'Current location', ...here, gps: true } }])
    assert.equal(output.searchedNear, 'along the route from Current location to Avalon Mall')
    assert.equal(destinations[0].placeId, 'g1')
  })

  it('a chain for a stop counts as a type: Tim Hortons is searched along the route', async () => {
    const { output, asked, routes } = await searchOutput({ query: 'Tim Hortons', placeIs: 'type', slot: 'stop', start: 'here', destination: 'p1' })
    assert.equal(routes.length, 1)
    assert.equal(asked.near.length, 0)
    assert.deepEqual((asked.along as { text: string }[]).map((a) => a.text), ['Tim Hortons'])
    assert.equal(output.searchedNear, 'along the route from Current location to Avalon Mall')
  })

  it('a type for a stop without a location: along the route between two ids', async () => {
    const { output, asked } = await searchOutput({ placeIs: 'type', slot: 'stop', start: 'p2', destination: 'p1' }, noGps)
    assert.equal(asked.along.length, 1)
    assert.equal(output.searchedNear, 'along the route from Jumping Bean to Avalon Mall')
  })

  it('a type for a stop without the start or the destination is refused, saying what to do', async () => {
    for (const ends of [{}, { start: 'here' }, { destination: 'p1' }]) {
      const { result, asked, routes } = await searchOutput({ placeIs: 'type', slot: 'stop', ...ends })
      assert.equal(result.isError, true)
      assert.match(String(result.output), /settle the start and destination first, then pass their ids as start and destination/)
      assert.deepEqual(asked, { near: [], along: [] })
      assert.equal(routes.length, 0)
    }
  })

  it('refuses "here" without a location, for the destination and for a stop', async () => {
    for (const args of [{ placeIs: 'type', slot: 'destination', start: 'here' }, { placeIs: 'type', slot: 'stop', start: 'here', destination: 'p1' }]) {
      const { result, asked } = await searchOutput(args, noGps)
      assert.equal(result.isError, true)
      assert.match(String(result.output), /startLocation is "not available", so "here" cannot be used: use a place id/)
      assert.deepEqual(asked, { near: [], along: [] })
    }
  })

  it('refuses an id nobody handed out', async () => {
    for (const args of [{ placeIs: 'type', slot: 'destination', start: 'p9' }, { placeIs: 'type', slot: 'stop', start: 'here', destination: 'p9' }]) {
      const { result, asked } = await searchOutput(args)
      assert.equal(result.isError, true)
      assert.match(String(result.output), /Unknown place id "p9"/)
      assert.deepEqual(asked, { near: [], along: [] })
    }
  })

  it('needs placeIs and slot', async () => {
    const { result, asked } = await searchOutput({})
    assert.equal(result.isError, true)
    assert.deepEqual(asked, { near: [], along: [] })
  })

  it('describes the places it found, with ids for the model', async () => {
    const { output, reply } = await searchOutput({ placeIs: 'name', slot: 'destination' })
    assert.deepEqual(
      (output.places as { id: string; name: string; wheelchairParking?: boolean }[]).map((p) => [p.id, p.name, p.wheelchairParking]),
      [['p3', 'Irving', undefined], ['p4', 'Esso', true]],
    )
    assert.ok(reply.places?.some((p) => p.placeId === 'g4'))
  })

  it('keeps only confirmed wheelchair parking when asked, and says how many it left out', async () => {
    const { output } = await searchOutput({ placeIs: 'type', slot: 'start', wheelchairParking: true })
    assert.deepEqual((output.places as { name: string }[]).map((p) => p.name), ['Esso'])
    assert.equal(output.leftOutWithoutConfirmedWheelchairParking, 1)
  })

  it('looks in a configured default area', async () => {
    const asked: unknown[] = []
    const provider = fakePlaces(async (req) => (asked.push(req), fuel))
    const { llm, requests } = scriptedLlm({ toolCalls: [call('search_places', { query: 'fuel', placeIs: 'name', slot: 'destination' })] }, { text: 'ok' })
    const agent = createAgentService({
      llm,
      store: memoryStore().store,
      log: silent,
      placeProvider: provider,
      routeProvider: fakeRoutes().provider,
      runLog: memoryRunLog().runLog,
      clock,
      defaultArea: defaultAreaAt({ lat: 45, lng: -60 }),
    })
    await agent.chat('u1', request(noGps))
    assert.deepEqual(asked, [{ text: 'fuel', near: { lat: 45, lng: -60 } }])
    assert.match(String((lastResults(requests[1].messages)[0].output as { searchedNear: string }).searchedNear), /^the default area \(45, -60\)/)
  })
})
