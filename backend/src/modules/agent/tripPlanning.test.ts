// The conversation's trip through update_trip and show_trip, and the places search_places finds for it.
// A scripted model and fake providers: no real model or Google.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { NoRouteError, UpstreamError } from '../../core/errors.js'
import type { LlmProvider, LlmReply } from '../../providers/llmProvider.js'
import type { PlaceProvider } from '../../providers/placeProvider.js'
import type { TripDraft } from '../../shared/tripDraft.js'
import { answer, call, CONVERSATION, DRAFT_ID, fakePlaces, fakeRoutes, lastResults, memoryDrafts, memoryRunLog, memoryStore, place, scriptedLlm, silent } from './agent.fake.js'
import { chatReply, type ChatReply, type ChatRequest, type KnownPlace } from './agent.schemas.js'
import { createAgentService, DRIVE_NOT_CHECKED } from './agent.service.js'
import { minutesUntil, offsetMinutes, readClock } from './localTime.js'
import { STOP_MINUTES } from './stopEstimates.js'
import { LEAVE_PASSED } from './tripPlanning.js'
import { matchOf } from './tools/searchPlaces.js'

const mall: KnownPlace = { placeId: 'g1', name: 'Avalon Mall', address: '48 Kenmount Rd', lat: 47.5578, lng: -52.7391 }
const bean: KnownPlace = { placeId: 'g2', name: 'Jumping Bean', address: '1 Water St', lat: 47.56, lng: -52.71 }
const irving: KnownPlace = { placeId: 'g3', name: 'Irving', address: '5 Topsail Rd', lat: 47.55, lng: -52.75 }
const here = { lat: 47.57, lng: -52.73 }
// 17:35:40 UTC is 14:05 in St. John's.
const clock = () => new Date('2026-12-21T17:35:40Z')
const now = '2026-12-21T14:05:00-03:30'
// With no saved trip, the client's places are p1 (Avalon Mall), p2 (Jumping Bean) and p3 (Irving).
const request = (extra: Partial<ChatRequest> = {}): ChatRequest => ({
  conversationId: CONVERSATION,
  message: 'mall with a coffee on the way',
  location: here,
  places: [mall, bean, irving],
  now,
  ...extra,
})
type Step = Partial<LlmReply> | ((req: Parameters<LlmProvider['reply']>[0]) => Partial<LlmReply>)

function setup(llm: LlmProvider, { minutes = 20, draft, at = clock, places = fakePlaces(), routes = fakeRoutes(minutes) }: { minutes?: number; draft?: TripDraft; at?: () => Date; places?: PlaceProvider; routes?: ReturnType<typeof fakeRoutes> } = {}) {
  const chat = memoryStore()
  const drafts = memoryDrafts(draft)
  const agent = createAgentService({ llm, store: chat.store, drafts: drafts.drafts, log: silent, placeProvider: places, routeProvider: routes.provider, runLog: memoryRunLog().runLog, clock: at })
  return { agent, chat: chat.saved, drafts, routes }
}

/** One turn: the model's steps, then what it was told after each and the reply. */
async function turn(steps: Step[], extra: Partial<ChatRequest> = {}, opts: Parameters<typeof setup>[1] = {}) {
  const { llm, requests } = scriptedLlm(...steps)
  const env = setup(llm, opts)
  const reply = await env.agent.chat('u1', request(extra))
  const result = (round: number, i = 0) => lastResults(requests[round].messages)[i]
  return { ...env, reply, requests, result, output: (round = 1, i = 0) => result(round, i).output as Record<string, any> }
}
const update = (args: object = {}) => call('update_trip', args)
const show = () => call('show_trip')
const contextOf = (req: Parameters<LlmProvider['reply']>[0]) => {
  const last = [...req.messages].reverse().find((m) => m.role === 'user')
  return JSON.parse(String(last && 'content' in last ? last.content : '').split('\n')[0].replace(/^CONTEXT /, ''))
}
const card = (reply: ChatReply, type: string) => reply.parts.find((p) => p.type === type) as any

describe('local time', () => {
  it('reads the offset of the client’s time', () => {
    assert.equal(offsetMinutes('2026-12-21T14:05:00-03:30'), -210)
    assert.equal(offsetMinutes('2026-12-21T14:05:00+05:45'), 345)
    assert.equal(offsetMinutes('2026-12-21T14:05:00Z'), 0)
  })

  it('reads a said time: exact with am or pm or off a 12-hour clock, otherwise both readings', () => {
    assert.deepEqual(readClock('3:00'), { either: ['03:00', '15:00'] })
    assert.deepEqual(readClock('12:15'), { either: ['00:15', '12:15'] })
    assert.deepEqual(readClock('3:30 pm'), { exact: '15:30' })
    assert.deepEqual(readClock('9:00 am'), { exact: '09:00' })
    assert.deepEqual(readClock('15:30'), { exact: '15:30' })
    assert.deepEqual(readClock('0:40'), { exact: '00:40' })
    assert.equal(readClock('13:00 pm'), null)
    assert.equal(readClock('24:00'), null)
  })

  it('finds the next HH:mm within 12 hours, past midnight too', () => {
    const at = new Date('2026-12-22T03:20:00Z') // 23:50 in St. John's
    assert.equal(minutesUntil('00:40', at, -210), 50)
    assert.equal(minutesUntil('23:40', at, -210), null)
  })
})

describe('update_trip: changes merge into the trip', () => {
  it('keeps what is left out, clears with null, replaces the stops, and saves the trip once the turn succeeds', async () => {
    const { drafts, reply } = await turn([
      { toolCalls: [update({ destination: 'p1', stops: [{ id: 'p2', purpose: 'coffee' }], arriveBy: '16:30' })] },
      // The stops are replaced in the order sent; Jumping Bean keeps its purpose.
      { toolCalls: [update({ stops: [{ id: 'p3', purpose: 'fuel' }, { id: 'p2' }] }), update({ arriveBy: null })] },
      answer('Done.'),
    ])
    assert.deepEqual(drafts.saved(), {
      start: 'here',
      stops: [
        { place: irving, purpose: 'fuel' },
        { place: bean, purpose: 'coffee' },
      ],
      destination: mall,
    })
    assert.equal(drafts.saves(), 1)
    assert.deepEqual(reply.parts, [{ type: 'text', text: 'Done.' }])
  })

  it('keeps a stop’s minutes when it is sent again, and null clears them', async () => {
    const { drafts } = await turn([
      { toolCalls: [update({ destination: 'p1', stops: [{ id: 'p2', purpose: 'coffee', minutes: 20 }, { id: 'p3', purpose: 'fuel', minutes: 5 }] })] },
      { toolCalls: [update({ stops: [{ id: 'p2' }, { id: 'p3', minutes: null }] })] },
      answer('ok'),
    ])
    assert.deepEqual(drafts.saved()?.stops.map((s) => [s.place.name, s.minutes]), [['Jumping Bean', 20], ['Irving', undefined]])
  })

  it('refuses the same place twice, an unknown id, "here" without a location and another day, changing nothing', async () => {
    for (const [args, extra, expected] of [
      [{ stops: [{ id: 'p2' }, { id: 'p2' }] }, {}, /Jumping Bean is in stops twice/],
      [{ destination: 'p9' }, {}, /Unknown place id "p9"/],
      [{ start: 'here' }, { location: undefined }, /"here" cannot be used/],
      [{ stops: [{ id: 'here' }] }, { location: undefined }, /"here" cannot be used/],
      [{ destination: 'p1', day: 'other' }, {}, /only be planned for today/],
    ] as const) {
      const { result, drafts } = await turn([{ toolCalls: [update(args)] }, answer('Which?')], extra)
      assert.equal(result(1).isError, true)
      const output = result(1).output
      assert.match(typeof output === 'string' ? output : JSON.stringify(output), expected)
      assert.equal(drafts.saves(), 0)
    }
  })

  it('takes "here" as a stop or the destination as where the person is now', async () => {
    const { drafts } = await turn([{ toolCalls: [update({ stops: [{ id: 'p1', purpose: 'other' }], destination: 'here' })] }, answer('ok')])
    assert.deepEqual(drafts.saved()?.destination, { placeId: 'here', name: 'Current location', address: '', ...here })
  })

  it('turns times from now into clock times in code; without the person’s clock, the time stays vague', async () => {
    const withClock = await turn([{ toolCalls: [update({ destination: 'p1', leaveInMinutes: 20 })] }, answer('ok')])
    assert.equal(withClock.drafts.saved()?.leaveAt, '14:25')
    const without = await turn([{ toolCalls: [update({ destination: 'p1', arriveInMinutes: 30 })] }, answer('ok')], { now: undefined })
    assert.deepEqual(without.drafts.saved()?.vagueTime, { about: 'arrive', said: 'in 30 minutes' })
    // An exact time settles a vague one.
    const settled = await turn([{ toolCalls: [update({ vagueTime: { about: 'leave', said: 'this afternoon' } }), update({ leaveAt: '15:00' })] }, answer('ok')])
    assert.deepEqual([settled.drafts.saved()?.leaveAt, settled.drafts.saved()?.vagueTime], ['15:00', undefined])
  })

  it('starts a new trip "here" when the location is known, and saves nothing for a turn that changed nothing', async () => {
    const { requests, drafts } = await turn([answer('Where to?')])
    assert.deepEqual(contextOf(requests[0]).currentTrip, { start: 'here' })
    assert.equal(drafts.saves(), 0)
    const noGps = await turn([answer('Where are you starting from?')], { location: undefined })
    assert.equal(contextOf(noGps.requests[0]).currentTrip, undefined)
  })

  it('writes the times set on the card into the trip, over anything said before', async () => {
    const draft: TripDraft = { start: 'here', stops: [{ place: bean, purpose: 'coffee' }], destination: mall, vagueTime: { about: 'leave', said: 'later' } }
    const { requests, drafts } = await turn([answer('ok')], { tripTimes: { stops: [{ placeId: 'g2', minutes: 25 }], anchor: { type: 'leave', at: '15:10' } } }, { draft })
    assert.deepEqual(drafts.saved(), { start: 'here', stops: [{ place: bean, purpose: 'coffee', minutes: 25 }], destination: mall, leaveAt: '15:10' })
    const { currentTrip } = contextOf(requests[0])
    assert.deepEqual(currentTrip.stops, [{ id: 'p1', name: 'Jumping Bean', purpose: 'coffee', minutes: 25 }])
    assert.equal(currentTrip.leaveAt, '15:10')
  })

  it('saves nothing when the turn fails', async () => {
    const boom = () => {
      throw new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true)
    }
    const { llm } = scriptedLlm({ toolCalls: [update({ destination: 'p1' })] }, boom)
    const { agent, drafts } = setup(llm)
    const destinations: KnownPlace[] = []
    await assert.rejects(agent.chat('u1', request(), { onRoute: (p) => destinations.push(p) }), UpstreamError)
    assert.equal(drafts.saves(), 0)
    // The turn got as far as a route, so the error can say where they were going.
    assert.deepEqual(destinations, [mall])
  })
})

describe('update_trip: a time as they said it', () => {
  it('takes "3:00" as the soonest of 03:00 and 15:00 still ahead today, and keeps an exact time as given', async () => {
    const said = async (args: object, at = clock) => {
      const env = await turn([{ toolCalls: [update({ destination: 'p1', ...args })] }, answer('ok')], {}, { at })
      return { trip: env.drafts.saved(), result: env.result(1) }
    }
    assert.equal((await said({ leaveAt: '3:00' })).trip?.leaveAt, '15:00')
    assert.equal((await said({ arriveBy: '15:30' })).trip?.arriveBy, '15:30')
    assert.equal((await said({ leaveAt: '3:30 pm' })).trip?.leaveAt, '15:30')
    // At 16:00 both readings of "3:00" are gone for today: the same refusal as a time that has passed.
    const late = await said({ leaveAt: '3:00' }, () => new Date('2026-12-21T19:30:00Z'))
    assert.deepEqual(late.result.output, { error: LEAVE_PASSED })
  })

  it('leaves "3:00" for the times card when the person’s clock is not known', async () => {
    const { drafts } = await turn([{ toolCalls: [update({ destination: 'p1', arriveBy: '3:00' })] }, answer('ok')], { now: undefined })
    assert.deepEqual([drafts.saved()?.arriveBy, drafts.saved()?.vagueTime], [undefined, { about: 'arrive', said: '3:00' }])
  })

  it('refuses what is not a time', async () => {
    const { result } = await turn([{ toolCalls: [update({ destination: 'p1', leaveAt: '13:00 pm' })] }, answer('ok')])
    assert.equal(result(1).isError, true)
  })
})

describe('update_trip: the check', () => {
  it('routes only once the start and destination are set, and says what is missing', async () => {
    const { output, routes } = await turn([{ toolCalls: [update({ stops: [{ id: 'p2', purpose: 'coffee' }] })] }, answer('ok')])
    assert.equal(routes.requests.length, 0)
    assert.deepEqual(output(), {
      start: 'here',
      destination: null,
      stops: [{ name: 'Jumping Bean', purpose: 'coffee', minutes: 15, isEstimate: true }],
      missing: ['destination not set'],
      toConfirm: ['stop 1 (Jumping Bean) has no time: the coffee estimate of 15 min is used'],
    })
  })

  it('adds the drive and the stops and says how much time is spare', async () => {
    const { output } = await turn([{ toolCalls: [update({ destination: 'p1', stops: [{ id: 'p2', purpose: 'coffee' }], arriveBy: '16:30' })] }, answer('ok')])
    assert.deepEqual(output(), {
      start: 'here',
      destination: 'Avalon Mall',
      stops: [{ name: 'Jumping Bean', purpose: 'coffee', minutes: 15, isEstimate: true }],
      arriveBy: '16:30',
      missing: [],
      toConfirm: ['stop 1 (Jumping Bean) has no time: the coffee estimate of 15 min is used'],
      driveMinutes: 20,
      km: 20,
      legs: [
        { to: 'Jumping Bean', km: 10, minutes: 10 },
        { to: 'Avalon Mall', km: 10, minutes: 10 },
      ],
      stopMinutes: 15,
      totalMinutes: 35,
      // An arrive-by time and no departure: the latest it can leave, and the time to spare before then.
      leave: 'by 15:55',
      arrival: '16:30',
      spareMinutes: 110,
    })
  })

  it('arrives from leaving now, says how late, counts across midnight and says when a time has passed', async () => {
    const check = async (args: object, opts: Parameters<typeof setup>[1] = {}, extra: Partial<ChatRequest> = {}) =>
      (await turn([{ toolCalls: [update({ destination: 'p1', ...args })] }, answer('ok')], extra, opts)).output()
    assert.deepEqual(Object.values((({ leave, arrival }) => ({ leave, arrival }))(await check({}))), ['now', '14:25'])
    assert.equal((await check({ arriveBy: '14:20' })).lateMinutes, 5)
    const midnight = await check({ arriveBy: '00:40' }, { at: () => new Date('2026-12-22T03:20:00Z') })
    assert.deepEqual([midnight.leave, midnight.arrival, midnight.spareMinutes], ['by 00:20 on 2026-12-22', '00:40 on 2026-12-22', 30])
    assert.match(String((await check({ arriveBy: '9:00 am' })).problem), /passed/)
    assert.match(String((await check({ arriveBy: '16:30' }, {}, { now: undefined })).arrival), /Unknown/)
  })

  it('puts the drive in currentTrip, so "how long?" needs no tool call', async () => {
    const draft: TripDraft = { start: 'here', stops: [{ place: bean, purpose: 'coffee', minutes: 10 }], destination: mall }
    const { requests, routes, drafts, reply } = await turn([answer('About 30 minutes.')], { message: 'how long will it take?' }, { draft })
    const trip = contextOf(requests[0]).currentTrip
    assert.deepEqual([trip.driveMinutes, trip.km, trip.totalMinutes, trip.leave, trip.arrival], [20, 20, 30, 'now', '14:35'])
    assert.deepEqual(trip.stops, [{ id: 'p1', name: 'Jumping Bean', purpose: 'coffee', minutes: 10 }])
    assert.equal(trip.legs, undefined)
    assert.equal(routes.requests.length, 1)
    assert.equal(drafts.saves(), 0)
    assert.deepEqual(reply.parts, [{ type: 'text', text: 'About 30 minutes.' }])
  })

  it('leaves the drive out with a note when it cannot be worked out at the start, and the turn goes on', async () => {
    const draft: TripDraft = { start: 'here', stops: [], destination: mall }
    const down = fakeRoutes(20, () => new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true))
    const { requests, reply } = await turn([answer('Let me check.')], { message: 'how long?' }, { draft, routes: down })
    const trip = contextOf(requests[0]).currentTrip
    assert.equal(trip.driveMinutes, undefined)
    assert.equal(trip.note, DRIVE_NOT_CHECKED)
    assert.deepEqual(reply.parts, [{ type: 'text', text: 'Let me check.' }])
    const none = await turn([answer('No route.')], {}, { draft, routes: fakeRoutes(20, () => new NoRouteError()) })
    assert.match(contextOf(none.requests[0]).currentTrip.note, /no driving route/)
  })

  it('keeps no change that has no driving route, and says so', async () => {
    const { result, drafts } = await turn([{ toolCalls: [update({ destination: 'p1' })] }, answer('No route.')], {}, { routes: fakeRoutes(20, () => new NoRouteError()) })
    assert.match(JSON.stringify(result(1).output), /No driving route/)
    assert.equal(drafts.saves(), 0)
  })
})

describe('show_trip: code picks the card', () => {
  it('shows the times card while a stop has no time, with the estimate, leaving now', async () => {
    const { reply, chat } = await turn([{ toolCalls: [update({ destination: 'p1', stops: [{ id: 'p2', purpose: 'coffee' }, { id: 'p3', purpose: 'fuel', minutes: 5 }] }), show()] }])
    assert.deepEqual(reply.parts, [
      {
        type: 'trip-times',
        stops: [
          { placeId: 'g2', name: 'Jumping Bean', minutes: STOP_MINUTES.coffee },
          { placeId: 'g3', name: 'Irving', minutes: 5 },
        ],
        anchor: { type: 'leave', at: 'now' },
      },
    ])
    assert.equal(chat[1].content, '(Trip times card shown)')
  })

  it('leaves a vague time for the person to choose on the card', async () => {
    const { reply } = await turn([{ toolCalls: [update({ destination: 'p1', vagueTime: { about: 'arrive', said: 'around 4' } }), show()] }])
    assert.deepEqual(card(reply, 'trip-times').anchor, { type: 'arriveBy', time: null })
  })

  it('shows the trip card with its trip id once every time is set, routing once', async () => {
    const { reply, routes, chat } = await turn([{ toolCalls: [update({ destination: 'p1', stops: [{ id: 'p2', purpose: 'coffee', minutes: 15 }], arriveBy: '16:30' }), show()] }])
    assert.deepEqual(reply.parts, [
      {
        type: 'trip-plan',
        tripId: DRAFT_ID,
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
    assert.equal(routes.requests.length, 1)
    assert.equal(chat[1].content, '(Trip card shown)')
  })

  it('refuses without a destination or with a passed time, and shows no card without a route', async () => {
    for (const [args, opts, expected] of [
      [{}, {}, /destination not set/],
      [{ destination: 'p1', arriveBy: '09:00' }, {}, /passed/],
      [{ destination: 'p1' }, { routes: fakeRoutes(20, () => new NoRouteError()) }, /No driving route/],
    ] as const) {
      const { reply, requests } = await turn([{ toolCalls: [show()] }, answer('What should change?')], {}, { ...opts, draft: { start: 'here', stops: [], ...('destination' in args && { destination: mall }), ...('arriveBy' in args && { arriveBy: args.arriveBy }) } })
      assert.match(JSON.stringify(lastResults(requests[1].messages)[0].output), expected)
      assert.deepEqual(reply.parts.map((p) => p.type), ['text'])
    }
  })

  it('shows the card without the check when the route service fails', async () => {
    const { reply } = await turn([{ toolCalls: [show()] }], {}, { draft: { start: 'here', stops: [], destination: mall }, routes: fakeRoutes(20, () => new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true)) })
    assert.equal(card(reply, 'trip-plan').arrival, undefined)
  })
})

describe('search_places', () => {
  const fuel = [place('g4', 'Irving', 47.55, -52.75, 'gas_station'), { ...place('g5', 'Esso', 47.56, -52.72, 'gas_station'), wheelchairParking: true }]
  const far = place('g6', 'Irving Corner Brook', 48.95, -57.95)
  const noGps = { location: undefined }
  const names = (output: Record<string, any>) => (output.places as { name: string }[]).map((p) => p.name)

  /** Runs one search, after the given trip changes, and returns what the model was told and what the providers were asked. */
  async function search(args: object, extra: Partial<ChatRequest> = {}, draft?: TripDraft, found = fuel) {
    const asked: { near: unknown[]; along: unknown[] } = { near: [], along: [] }
    const places = fakePlaces(async (req) => (asked.near.push(req), found), async (req) => (asked.along.push(req), found))
    const env = await turn([{ toolCalls: [call('search_places', { query: 'fuel', ...args })] }, answer('ok')], extra, { places, draft })
    return { ...env, output: env.output(), asked }
  }

  it('looks around the person, in any slot, when the trip has no start to look around', async () => {
    for (const slot of ['start', 'destination', 'stop']) {
      const { output, asked, routes } = await search({ slot }, {}, { start: 'here', stops: [] })
      assert.deepEqual(asked, { near: [{ text: 'fuel', near: here }], along: [] })
      assert.equal(routes.requests.length, 0)
      assert.equal(output.searchedNear, 'the person')
      assert.equal(output.ring, 'within 50 km')
    }
  })

  it('looks around the trip’s start for a destination or a stop, and around the person for a start', async () => {
    for (const slot of ['destination', 'stop']) {
      const { output, asked } = await search({ slot }, noGps, { start: mall, stops: [] })
      assert.deepEqual(asked.near, [{ text: 'fuel', near: { lat: mall.lat, lng: mall.lng } }])
      assert.equal(output.searchedNear, 'Avalon Mall')
      assert.equal(output.note, undefined)
    }
    const { asked } = await search({ slot: 'start' }, {}, { start: mall, stops: [] })
    assert.deepEqual(asked.near, [{ text: 'fuel', near: here }])
  })

  it('says when a destination was searched around the person because there is no start', async () => {
    const { output, asked } = await search({ slot: 'destination' }, {}, { stops: [] })
    assert.deepEqual(asked.near, [{ text: 'fuel', near: here }])
    assert.match(output.note, /Not around the start: it is not set/)
  })

  it('looks for a stop along the route between the trip’s start and destination, with no ring', async () => {
    for (const query of ['gas station', 'Tim Hortons']) {
      const { output, asked, routes } = await search({ query, slot: 'stop' }, {}, { start: 'here', stops: [], destination: mall })
      assert.equal(routes.requests.length, 1)
      assert.deepEqual(asked.along, [{ text: query, path: [here, { lat: mall.lat, lng: mall.lng }], near: { label: 'Current location', ...here, gps: true } }])
      assert.deepEqual(asked.near, [])
      assert.equal(output.searchedNear, 'along the route from Current location to Avalon Mall')
      assert.equal(output.ring, undefined)
    }
  })

  it('looks around the person for a stop before the route exists, with no note', async () => {
    const { output, asked, routes } = await search({ slot: 'stop' })
    assert.equal(routes.requests.length, 0)
    assert.deepEqual(asked, { near: [{ text: 'fuel', near: here }], along: [] })
    assert.equal(output.searchedNear, 'the person')
    assert.equal(output.ring, 'within 50 km')
    assert.equal(output.note, undefined)
    assert.deepEqual(names(output), ['Irving', 'Esso'])
  })

  it('falls back to the rings when the route has no stop of that kind', async () => {
    const asked: { near: unknown[]; along: unknown[] } = { near: [], along: [] }
    const places = fakePlaces(async (req) => (asked.near.push(req), fuel), async (req) => (asked.along.push(req), []))
    const env = await turn([{ toolCalls: [call('search_places', { query: 'fuel', slot: 'stop' })] }, answer('ok')], {}, { places, draft: { start: 'here', stops: [], destination: mall } })
    assert.equal(asked.along.length, 1)
    assert.deepEqual(asked.near, [{ text: 'fuel', near: here }])
    assert.equal(env.output().ring, 'within 50 km')
  })

  it('leaves out places over 50 km when there are some within it, and says which ring they came from', async () => {
    const { output, reply } = await search({ slot: 'start' }, {}, undefined, [fuel[0], far])
    assert.deepEqual(output.places, [{ id: 'p4', name: 'Irving', address: "Irving, St. John's", straightLineKm: 1.2, purpose: 'fuel' }])
    assert.equal(output.ring, 'within 50 km')
    assert.equal(output.match, 'one')
    assert.ok(reply.places?.some((p) => p.placeId === 'g4'))
    assert.ok(!reply.places?.some((p) => p.placeId === 'g6'))
  })

  it('keeps what the one search found, and says "anywhere", when nothing is within 50 km', async () => {
    const { output, asked } = await search({ slot: 'start' }, {}, undefined, [far])
    assert.deepEqual(names(output), ['Irving Corner Brook'])
    assert.equal(output.ring, 'anywhere')
    assert.equal(output.note, undefined)
    assert.equal(asked.near.length, 1)
  })

  it('keeps a named place however far away it is, as "anywhere"', async () => {
    // The Gander Mall is about 330 km from St. John's.
    const gander = place('g7', 'Gander Mall', 48.9569, -54.6089)
    const { output } = await search({ query: 'Gander Mall', slot: 'destination' }, {}, undefined, [gander])
    assert.deepEqual(names(output), ['Gander Mall'])
    assert.equal(output.match, 'one')
    assert.equal(output.ring, 'anywhere')
  })

  it('searches once more with no bias when the search found nothing at all', async () => {
    const { output, asked } = await search({ slot: 'destination' }, {}, { start: 'here', stops: [] }, [])
    assert.deepEqual(asked.near, [{ text: 'fuel', near: here }, { text: 'fuel', near: here, unbiased: true }])
    assert.deepEqual(output, { searchedNear: 'the person', ring: 'anywhere', match: 'none', places: [] })
  })

  it('with no location and no start, refuses a destination or a stop, and says to ask where they start', async () => {
    for (const slot of ['destination', 'stop']) {
      const { result, asked } = await search({ slot }, noGps, { stops: [] })
      assert.equal(result(1).isError, true)
      assert.match(JSON.stringify(result(1).output), /Ask where they are starting from/)
      assert.deepEqual(asked, { near: [], along: [] })
    }
  })

  it('with no location, looks everywhere for the start the person names', async () => {
    const { output, asked } = await search({ slot: 'start' }, noGps, { stops: [] })
    assert.deepEqual(asked.near, [{ text: 'fuel' }])
    assert.equal(output.ring, 'anywhere')
  })

  it('tells the model when a place is closed for now, and says nothing for open places', async () => {
    const capeSpear = { ...place('g8', 'Cape Spear Lighthouse', 47.5236, -52.6194), temporarilyClosed: true as const }
    const { output } = await search({ query: 'Cape Spear', slot: 'destination' }, {}, undefined, [capeSpear, fuel[0]])
    const shown = output.places as { name: string; temporarilyClosed?: boolean }[]
    assert.deepEqual(shown.map((p) => [p.name, p.temporarilyClosed]), [['Cape Spear Lighthouse', true], ['Irving', undefined]])
    assert.equal('temporarilyClosed' in shown[1], false)
  })

  it('says one matches only when the first place alone holds the query', () => {
    assert.equal(matchOf('Avalon Mall', ['Avalon Mall', 'Village Mall']), 'one')
    assert.equal(matchOf('gas station', ['Irving', 'Esso']), 'several')
    assert.equal(matchOf('mall', ['Avalon Mall', 'Village Mall']), 'several')
    assert.equal(matchOf('anything', ['Esso']), 'one')
    assert.equal(matchOf('anything', []), 'none')
  })

  it('keeps only confirmed wheelchair parking when asked, and says how many it left out', async () => {
    const { output } = await search({ slot: 'start', wheelchairParking: true })
    assert.deepEqual(names(output), ['Esso'])
    assert.equal(output.leftOutWithoutConfirmedWheelchairParking, 1)
  })

  it('filters for wheelchair parking after the rings, so a far place never takes the place of a near one', async () => {
    const accessibleFar = { ...far, wheelchairParking: true }
    const { output } = await search({ slot: 'start', wheelchairParking: true }, {}, undefined, [fuel[0], accessibleFar])
    assert.deepEqual(output.places, [])
    assert.equal(output.ring, 'within 50 km')
    assert.equal(output.leftOutWithoutConfirmedWheelchairParking, 1)
  })

  it('needs a slot', async () => {
    const { result, asked } = await search({ slot: undefined })
    assert.equal(result(1).isError, true)
    assert.deepEqual(asked, { near: [], along: [] })
  })
})

describe('a conversation with the saved trip', () => {
  it('plans, then "add a coffee stop": the model sends only the stops, and the card shows the whole trip', async () => {
    const coffee = [place('g7', 'Tim Hortons', 47.565, -52.735, 'coffee_shop')]
    const steps: Step[] = [
      // Turn 1: the mall by 16:30, shown.
      { toolCalls: [update({ destination: 'p1', arriveBy: '16:30' }), show()] },
      // Turn 2: coffee on the way, found along the route, then only the stops are sent.
      { toolCalls: [call('search_places', { query: 'coffee', slot: 'stop' })] },
      (req) => {
        const id = lastResults(req.messages)[0].output as { places: { id: string; purpose: string }[] }
        return { toolCalls: [update({ stops: [{ id: id.places[0].id, purpose: id.places[0].purpose, minutes: 10 }] }), show()] }
      },
    ]
    const { llm, requests } = scriptedLlm(...steps)
    const places = fakePlaces(async () => [], async () => coffee)
    const { agent, drafts } = setup(llm, { places })
    const first = await agent.chat('u1', request({ message: 'take me to Avalon Mall by 4:30' }))
    assert.equal(card(first, 'trip-plan').request.stops.length, 0)

    const second = await agent.chat('u1', request({ message: 'add a coffee stop', places: first.places }))
    // The model saw the trip so far, with its drive, and changed only the stops.
    const { driveMinutes, spareMinutes, ...trip } = contextOf(requests[1]).currentTrip
    assert.deepEqual(trip, { start: 'here', destination: { id: 'p1', name: 'Avalon Mall' }, arriveBy: '16:30', km: 10, stopMinutes: 0, totalMinutes: 20, leave: 'by 16:10', arrival: '16:30' })
    assert.deepEqual([driveMinutes, spareMinutes], [20, 125])
    const plan = card(second, 'trip-plan')
    assert.deepEqual([plan.request.from.label, plan.request.stops.map((s: { label: string; minutes: number }) => [s.label, s.minutes]), plan.request.to.label, plan.request.arriveBy], [
      'Current location',
      [['Tim Hortons', 10]],
      'Avalon Mall',
      '16:30',
    ])
    assert.equal(plan.tripId, DRAFT_ID)
    assert.deepEqual(drafts.saved()?.stops.map((s) => s.purpose), ['coffee'])
  })
})
