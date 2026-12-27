// What the tools refuse, save and work out, through a whole turn with a scripted model.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { NoRouteError } from '../../core/errors.js'
import type { TripDraft } from '../../shared/tripDraft.js'
import { distanceM } from '../../shared/geo.js'
import { call, does, fakePlaces, fakeRoutes, HOME, place, says, scriptedLlm, testAgent } from './agent.fake.js'

const { distanceM: _distance, wheelchairParking: _parking, ...mall } = place('g-mall', 'Avalon Mall')
const { distanceM: _d, wheelchairParking: _p, ...irving } = place('g-irving', 'Irving')
const cafes = [place('g-bean', 'Jumping Bean'), place('g-toslow', 'Toslow')]
const search = (query: string, slot: string, extra = {}) => call('search_places', { query, slot, ...extra })
const update = (args: object) => call('update_trip', args)

/** Runs one turn. Returns the trip after it and what the model got back for every call, in order. */
async function turn(rounds: ReturnType<typeof does>[], { draft, find = () => [], locationOff, ...rest }: { draft?: TripDraft; find?: Parameters<typeof fakePlaces>[0]; routes?: ReturnType<typeof fakeRoutes>; locationOff?: boolean } = {}) {
  const { llm, requests } = scriptedLlm(...rounds, says('Done.'))
  const { chat, state } = testAgent({ llm, places: fakePlaces(find).provider, draft, ...rest })
  await chat('go', locationOff ? { location: undefined } : {})
  const outputs = requests.at(-1)!.messages.flatMap((m) => (m.role === 'tool' ? m.results.map((r) => JSON.parse(JSON.stringify(r.output))) : []))
  return { draft: state.draft, outputs }
}

it('refuses an id that is made up or not read yet, and saves nothing', async () => {
  const { draft, outputs } = await turn(
    [
      does(update({ destinationId: 'p9' })),
      does(search('cafe', 'destination'), update({ destinationId: 'p1' })),
    ],
    { find: () => cafes },
  )
  assert.match(outputs[0].error, /No place has the id "p9"/)
  assert.match(outputs[2].error, /not read the result with "p1"/)
  assert.equal(draft, undefined)
})

it('leaves out a place the person has not chosen, and saves the rest', async () => {
  const { draft, outputs } = await turn(
    [
      does(search('Avalon Mall', 'destination'), search('cafe', 'stop')),
      does(update({ destinationId: 'p1', stops: [{ placeId: 'p2' }], arriveBy: '1 pm' })),
    ],
    { find: (text) => (text === 'cafe' ? cafes : [place('g-mall', 'Avalon Mall')]) },
  )
  assert.match(outputs[2].next.join(), /1:00 PM has passed.*p2, p3: not saved, because the person has not chosen yet/)
  assert.deepEqual(draft, { destination: mall, stops: [], arriveBy: '2026-12-24T16:30:00.000Z' })
})

it('changes only what is sent: the rest stays, null removes, stops replace the list', async () => {
  const draft = { destination: mall, stops: [{ ...irving, minutes: 10 }], arriveBy: '2026-12-24T20:00:00.000Z' }
  const after = await turn([does(search('Toslow', 'stop')), does(update({ stops: [{ placeId: 'p3' }, { placeId: 'p2' }], arriveBy: null }))], {
    draft,
    find: () => [cafes[1]],
  })
  assert.equal(after.draft?.destination?.placeId, 'g-mall')
  assert.deepEqual(after.draft?.stops.map((s) => [s.placeId, s.minutes]), [['g-toslow', undefined], ['g-irving', 10]])
  assert.equal(after.draft?.arriveBy, undefined)
  assert.deepEqual(after.outputs[1].next, ['p3: 15 minutes each is a guess. Say it, and ask if that is right.'])
})

it('says which place left the trip, and that a new stop is a guess, also when it was the destination', async () => {
  const draft = { destination: mall, stops: [{ ...irving, minutes: 10 }] }
  const { outputs } = await turn([does(search('Toslow', 'destination')), does(update({ destinationId: 'p3', stops: [{ placeId: 'p1' }] }))], { draft, find: () => [cafes[1]] })
  assert.deepEqual(outputs[1].next, ['p2: no longer in the trip. Say so.', 'p1: 15 minutes each is a guess. Say it, and ask if that is right.'])
})

it('saves nothing when no road reaches the trip', async () => {
  const routes = { computeRoute: async () => Promise.reject(new NoRouteError()) }
  const { draft, outputs } = await turn([does(search('Toslow', 'destination')), does(update({ destinationId: 'p1' }))], { routes, find: () => [cafes[1]] })
  assert.match(outputs[1].error, /No road reaches this trip/)
  assert.equal(draft, undefined)
})

it('keeps the places when a time has passed or cannot be read, and asks for the time', async () => {
  for (const [said, need] of [['1 pm', /arriveBy: 1:00 PM has passed/], ['this afternoon', /arriveBy cannot be read/]] as const) {
    const { draft, outputs } = await turn([does(search('Toslow', 'destination')), does(update({ destinationId: 'p1', arriveBy: said }))], { find: () => [cafes[1]] })
    assert.equal(draft?.destination?.placeId, 'g-toslow')
    assert.match(outputs[1].next.join(), need)
  }
})

it('says what to do with a search, and never sends "home" to the map service', async () => {
  const far = place('g-far', 'Gander Mall', 48.95, -54.6)
  const found: Record<string, typeof cafes> = {
    'Avalon Mall': [place('g1', 'Avalon Mall'), place('g2', 'Avalon Mall Food Court')],
    'Tim Hortons': [place('g3', 'Tim Hortons'), place('g4', 'Tim Hortons', 47.561)],
    'gas station': [place('g5', 'Ultramar - Gas Station'), place('g6', 'Esso')],
    'Gander Mall': [far],
    'near and far': [cafes[0], far],
    Zorblax: [],
    home: cafes,
    "my mom's house": cafes,
  }
  const queries = Object.keys(found)
  const { outputs } = await turn([does(...queries.map((q) => search(q, 'destination')))], { find: (text) => found[text] })
  const expected = [[/^Save it/, 1], [/Ask which one/, 2], [/Ask which one/, 2], [/within 50 km/, 1], [/^Save it/, 1], [/^Nothing was found/, 0], [/only they know/, 0], [/only they know/, 0]] as const
  expected.forEach(([next, count], i) => (assert.match(outputs[i].next, next, queries[i]), assert.equal(outputs[i].places.length, count, queries[i])))
})

it('asks before starting far from St. John\'s when their location is off', async () => {
  const start = (found: (typeof cafes)[0]) => turn([does(search('36 Ridge Road', 'start')), does(update({ startId: 'p1' }))], { find: () => [found], locationOff: true })
  const far = await start(place('g-dc', '36 Ridge Rd SE', 38.88, -76.95))
  assert.match(far.outputs[0].next, /within 50 km/)
  assert.equal(far.draft, undefined)
  assert.equal((await start(place('g-ridge', '36 Ridge Road'))).draft?.start?.placeId, 'g-ridge')
})

it('lets no other place become the destination once they named home', async () => {
  const { outputs } = await turn([does(search('home', 'destination')), does(search('Toslow', 'destination'))], { find: () => [cafes[1]] })
  assert.match(outputs[1].next, /only they know/)
  assert.deepEqual(outputs[1].places, [])
})

it('asks where home is when it is the start or a stop too', async () => {
  for (const slot of ['start', 'stop']) {
    const { outputs } = await turn([does(search('home', slot), search('Toslow', 'destination')), does(update({ destinationId: 'p1' }))], { find: () => [cafes[1]] })
    assert.deepEqual(outputs[2].next, [`The ${slot} is a place only they know. Ask for its address.`])
  }
})

it('offers only places confirmed to have accessible parking when asked', async () => {
  const find = () => [cafes[0], place('g-ok', 'Rocket Bakery', 47.56, -52.71, { wheelchairParking: true })]
  const { outputs } = await turn([does(search('cafe', 'destination', { wheelchairParking: true }))], { find })
  assert.deepEqual(outputs[0].places.map((p: { name: string }) => p.name), ['Rocket Bakery'])
})

it('says so when they want something the app cannot check or do', async () => {
  const { outputs } = await turn([does(search('Toslow', 'destination', { otherWishes: 'quiet' })), does(update({ destinationId: 'p1' }))], { find: () => [cafes[1]] })
  assert.match(outputs[0].next, /^Save it.*cannot check/)
  assert.match(outputs[1].next.join(), /cannot check/)
  const trip = await turn([does(update({ otherWishes: 'by bus' }))], { draft: { destination: mall, stops: [] } })
  assert.match(trip.outputs[0].next.join(), /cannot check/)
})

it('looks for the nearest one only when asked, and still along the route for a stop', async () => {
  // They start at 47.56, -52.71. Google lists the one further away first.
  const stations = [place('g-far', 'Far Gas', 47.6), place('g-near', 'Near Gas', 47.561)]
  const run = async (args: ReturnType<typeof search>, draft?: TripDraft, message = 'nearest gas station') => {
    const { provider, searches } = fakePlaces(() => stations)
    const { llm } = scriptedLlm(does(args), says('Which one?'))
    const { parts } = await testAgent({ llm, places: provider, draft }).chat(message)
    const card = parts.at(-1)!
    assert.ok(card.type === 'place-choices')
    return { searches, names: card.questions[0].places.map((p) => p.name) }
  }
  assert.deepEqual((await run(search('gas station', 'destination', { nearest: true }))).searches, [{ text: 'gas station', where: 'around', nearest: true }])
  assert.deepEqual((await run(search('gas station', 'destination'))).searches, [{ text: 'gas station', where: 'around' }])
  const trip = { destination: mall, stops: [] }
  assert.deepEqual(await run(search('gas station', 'stop', { nearest: true }), trip), { searches: [{ text: 'gas station', where: 'route' }], names: ['Near Gas', 'Far Gas'] })
  assert.deepEqual((await run(search('gas station', 'stop'), trip)).names, ['Far Gas', 'Near Gas'])
  // The model asks for the nearest on its own.
  for (const message of ['take me to a gas station', 'gas station before the store closes']) {
    assert.deepEqual((await run(search('gas station', 'destination', { nearest: true }), undefined, message)).searches, [{ text: 'gas station', where: 'around' }], message)
    assert.deepEqual((await run(search('gas station', 'stop', { nearest: true }), trip, message)).names, ['Far Gas', 'Near Gas'], message)
  }
})

it('remembers that they asked for the nearest while Mate asked where they start, but no longer than that', async () => {
  const { provider, searches } = fakePlaces(() => cafes)
  const nearest = does(search('cafe', 'destination', { nearest: true }))
  const { llm } = scriptedLlm(says('Where do you start?'), nearest, says('Which one?'), nearest, says('Which one?'))
  const { chat } = testAgent({ llm, places: provider })
  for (const message of ['take me to the closest cafe', 'I am at City Hall', 'show me cafes again']) await chat(message)
  assert.deepEqual(searches, [{ text: 'cafe', where: 'around', nearest: true }, { text: 'cafe', where: 'around' }])
})

it('asks where they start when they want the nearest one and their location is off', async () => {
  const { outputs } = await turn([does(search('gas station', 'destination', { nearest: true }))], { locationOff: true })
  assert.match(outputs[0].error, /Ask where they start/)
})

it('starts where they are when the model searches for "current location"', async () => {
  const { outputs } = await turn([does(search('current location', 'start'), search('Avalon Mall', 'destination'), search('Toslow', 'stop'))], { find: () => [cafes[1]] })
  assert.match(outputs[0].next, /Send startId as null/)
  assert.match(outputs[2].next, /^Save it/)
})

it('works out when the trip arrives, and how early or late that is', async () => {
  // 20 minutes of driving and one 15 minute stop, from 2:05 pm.
  const plan = async (times: object) => (await turn([does(update(times))], { draft: { destination: mall, stops: [irving] } })).outputs[0]
  const { stops, drive } = await plan({})
  assert.deepEqual(stops, [{ id: 'p2', name: 'Irving', minutes: 15, isEstimate: true }])
  assert.deepEqual(drive, { driveMinutes: 20, km: 20, totalMinutes: 35, arrives: '2:40 PM' })
  assert.deepEqual((await plan({ arriveBy: '3 pm' })).drive, { driveMinutes: 20, km: 20, totalMinutes: 35, arrives: '3:00 PM', leaveBy: '2:25 PM' })
  const late = await plan({ arriveBy: 'in 10 minutes' })
  assert.match(late.next[0], /^They would be 25 minutes late/)
  assert.deepEqual(late.drive, { driveMinutes: 20, km: 20, totalMinutes: 35, arrives: '2:40 PM', lateMinutes: 25 })
  assert.equal((await plan({ leaveAt: '11:50 pm' })).drive.arrives, 'Fri, Dec 25, 12:25 AM')
})

it('lets the latest message set the time: a new one replaces the other, and both in one message stay', async () => {
  // It is 2:05 pm. Saved times are UTC: 4:30 pm is 20:00.
  const [at3, at430, at5] = ['2026-12-24T18:30:00.000Z', '2026-12-24T20:00:00.000Z', '2026-12-24T20:30:00.000Z']
  const cases: { message: string; saved: Partial<TripDraft>; calls: object[]; leaveAt?: string; arriveBy?: string; says?: RegExp }[] = [
    { message: 'I want to leave now', saved: { arriveBy: at430 }, calls: [{ leaveAt: 'now' }], says: /arriveBy 4:30 PM: no longer in the trip/ },
    { message: 'I want to leave now', saved: { arriveBy: at430 }, calls: [{ leaveAt: 'now', arriveBy: '4:30 pm' }] },
    { message: 'let us go', saved: { arriveBy: at430 }, calls: [{ leaveAt: 'now' }, { arriveBy: '4:30 pm' }] },
    { message: 'just leave now', saved: { arriveBy: '2026-12-24T16:30:00.000Z' }, calls: [{ leaveAt: 'now' }] },
    { message: 'get me there ASAP', saved: { leaveAt: at3 }, calls: [{ arriveBy: 'ASAP' }] },
    { message: 'leave at 3 pm', saved: { arriveBy: at430 }, calls: [{ leaveAt: '3 pm' }], leaveAt: at3 },
    { message: 'be there by 5 pm', saved: { leaveAt: at3 }, calls: [{ arriveBy: '5 pm' }], arriveBy: at5, says: /leaveAt 3:00 PM: no longer in the trip/ },
    { message: 'leave at 3 pm and be there by 4:30 pm', saved: {}, calls: [{ leaveAt: '3 pm', arriveBy: '4:30 pm' }], leaveAt: at3, arriveBy: at430 },
    { message: 'leave at 3 pm and be there by 4:30 pm', saved: {}, calls: [{ leaveAt: '3 pm' }, { arriveBy: '4:30 pm' }], leaveAt: at3, arriveBy: at430 },
    { message: 'leave at 3 pm, still there by 4:30 pm', saved: { arriveBy: at430 }, calls: [{ leaveAt: '3 pm', arriveBy: '4:30 pm' }], leaveAt: at3, arriveBy: at430 },
    { message: 'leave now and be there by 5 pm', saved: { arriveBy: at430 }, calls: [{ leaveAt: 'now', arriveBy: '5 pm' }], arriveBy: at5 },
    { message: 'stop for gas', saved: { arriveBy: at430 }, calls: [{ arriveBy: '4:30 pm', stops: [] }], arriveBy: at430 },
  ]
  for (const { message, saved, calls, leaveAt, arriveBy, says: told } of cases) {
    const { llm, requests } = scriptedLlm(...calls.map((c) => does(update(c))), says('Done.'))
    const { chat, state } = testAgent({ llm, draft: { destination: mall, stops: [], ...saved } })
    const { parts } = await chat(message)
    const label = `${message} ${JSON.stringify(calls)}`
    assert.deepEqual([state.draft?.leaveAt, state.draft?.arriveBy], [leaveAt, arriveBy], label)
    assert.equal(parts[1]?.type, 'trip-plan', label)
    if (told) assert.match(JSON.stringify(requests.at(-1)!.messages.at(-1)), told, label)
  }
})

it('leaves now when they say so: the card no longer waits for the old deadline', async () => {
  // The chat of 2026-12-27: 20 minutes of driving and a 15 minute stop, from 2:05 pm.
  const { llm } = scriptedLlm(does(update({ leaveAt: 'now' })), says('Leaving now.'))
  const { chat } = testAgent({ llm, draft: { destination: mall, stops: [irving], arriveBy: '2026-12-24T20:00:00.000Z' } })
  const card = (await chat('I want to leave now')).parts[1]
  assert.ok(card.type === 'trip-plan')
  assert.equal(card.departAt, undefined)
  assert.equal(card.request.arriveBy, undefined)
  assert.deepEqual(card.arrival, { at: '2026-12-24T18:10:00.000Z', stopMinutes: 15 })
})

it('does not let the model drop a deadline this message gave by leaving now', async () => {
  const { llm } = scriptedLlm(does(update({ arriveBy: '1 pm' })), does(update({ leaveAt: 'now' })), says('Done.'))
  const { chat, state } = testAgent({ llm, draft: { destination: mall, stops: [] } })
  await chat('arrive before 1 pm')
  assert.equal(state.draft?.arriveBy, '2026-12-24T16:30:00.000Z')
})

it('asks about a time that has passed, even when the model drops it, moves it or forgets', async () => {
  const { llm, requests } = scriptedLlm(does(update({ arriveBy: '1 pm' })), does(update({ arriveBy: null }), update({ arriveBy: 'tomorrow at 1 pm' })), says('Done.'))
  const { chat, state } = testAgent({ llm, draft: { destination: mall, stops: [] } })
  const { parts } = await chat('arrive before 1 pm')
  assert.equal(JSON.stringify(requests[2].messages.at(-1)).match(/Only the person can change arriveBy/g)?.length, 2)
  assert.equal(state.draft?.arriveBy, '2026-12-24T16:30:00.000Z')
  assert.deepEqual(parts[1].type === 'place-choices' && parts[1].questions, [{ slot: 'time', label: 'Time', places: [] }])
})

it('saves the time the person said, not another one', async () => {
  const { llm, requests } = scriptedLlm(does(update({ arriveBy: 'tomorrow at 4:30 pm' })), does(update({ arriveBy: '11:30 pm' })), says('Done.'))
  const { chat, state } = testAgent({ llm, draft: { destination: mall, stops: [] } })
  await chat('Gas station: Irving · Time: 11:30 pm')
  assert.match(JSON.stringify(requests[1].messages.at(-1)), /Their message says 11:30 PM. Send that./)
  assert.equal(state.draft?.arriveBy, '2026-12-25T03:00:00.000Z')
})

it("shows how far each choice is from the trip's start, or from the person when there is none", async () => {
  const { distanceM: _far, wheelchairParking: _none, ...signal } = place('g-signal', 'Signal Hill', 47.57, -52.6818)
  const cases = [
    { label: 'location off, start named', slot: 'destination', start: signal, locationOff: true, from: signal },
    { label: 'location on, another start', slot: 'destination', start: signal, from: signal },
    { label: 'location on, no start', slot: 'destination', from: HOME },
    { label: 'choosing the start, location on', slot: 'start', start: signal, from: HOME },
    { label: 'choosing the start, location off', slot: 'start', locationOff: true, from: undefined },
  ]
  for (const { label, slot, start, locationOff, from } of cases) {
    const { llm } = scriptedLlm(does(search('cafe', slot)), says('Which one?'))
    const { chat } = testAgent({ llm, places: fakePlaces(() => cafes).provider, draft: start && { start, stops: [] } })
    const card = (await chat('a cafe', locationOff ? { location: undefined } : {})).parts[1]
    assert.ok(card.type === 'place-choices', label)
    const asked = card.questions.find((q) => q.slot === slot)
    assert.deepEqual(asked?.places.map((p) => p.distanceM), cafes.map((p) => (from ? Math.round(distanceM(from, p)) : null)), label)
  }
})
