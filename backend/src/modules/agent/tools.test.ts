// What the tools refuse, save and work out, through a whole turn with a scripted model.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { NoRouteError } from '../../core/errors.js'
import type { TripDraft } from '../../shared/tripDraft.js'
import { call, does, fakePlaces, fakeRoutes, place, says, scriptedLlm, testAgent } from './agent.fake.js'

const { distanceM: _distance, wheelchairParking: _parking, ...mall } = place('g-mall', 'Avalon Mall')
const { distanceM: _d, wheelchairParking: _p, ...irving } = place('g-irving', 'Irving')
const cafes = [place('g-bean', 'Jumping Bean'), place('g-toslow', 'Toslow')]
const search = (query: string, slot: string, extra = {}) => call('search_places', { query, slot, ...extra })
const update = (args: object) => call('update_trip', args)

/** Runs one turn. Returns the trip after it and what the model got back for every call, in order. */
async function turn(rounds: ReturnType<typeof does>[], { draft, find = () => [], ...rest }: { draft?: TripDraft; find?: Parameters<typeof fakePlaces>[0]; routes?: ReturnType<typeof fakeRoutes> } = {}) {
  // Two replies at the end: the first may be sent back.
  const { llm, requests } = scriptedLlm(...rounds, says('Done.'), says('Done.'))
  const { chat, state } = testAgent({ llm, places: fakePlaces(find).provider, draft, ...rest })
  await chat('go')
  const outputs = requests.at(-1)!.messages.flatMap((m) => (m.role === 'tool' ? m.results.map((r) => JSON.parse(JSON.stringify(r.output))) : []))
  return { draft: state.draft, outputs }
}

it('refuses an id that is made up, not read yet or not chosen, and saves nothing', async () => {
  const { draft, outputs } = await turn(
    [
      does(update({ destinationId: 'p9' })),
      does(search('cafe', 'destination'), update({ destinationId: 'p1' })),
      does(update({ destinationId: 'p2' })),
    ],
    { find: () => cafes },
  )
  assert.match(outputs[0].error, /No place has the id "p9"/)
  assert.match(outputs[2].error, /not read the result with "p1"/)
  assert.match(outputs[3].error, /has not chosen "p2"/)
  assert.equal(draft, undefined)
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
})

it('saves nothing when no road reaches the trip', async () => {
  const routes = { computeRoute: async () => Promise.reject(new NoRouteError()) }
  const { draft, outputs } = await turn([does(search('Toslow', 'destination')), does(update({ destinationId: 'p1' }))], { routes, find: () => [cafes[1]] })
  assert.match(outputs[1].error, /No road reaches this trip/)
  assert.equal(draft, undefined)
})

it('keeps the places when a time has passed or cannot be read, and asks for the time', async () => {
  for (const [said, need] of [['1 pm', /arriveBy in the future: 1:00 PM has passed/], ['this afternoon', /an exact arriveBy: "this afternoon"/]] as const) {
    const { draft, outputs } = await turn([does(search('Toslow', 'destination')), does(update({ destinationId: 'p1', arriveBy: said }))], { find: () => [cafes[1]] })
    assert.equal(draft?.destination?.placeId, 'g-toslow')
    assert.match(outputs[1].needs.join(), need)
  }
})

it('says how clear a search is, and never sends "home" to the map service', async () => {
  const far = place('g-far', 'Gander Mall', 48.95, -54.6)
  const found: Record<string, typeof cafes> = {
    'Avalon Mall': [place('g1', 'Avalon Mall'), place('g2', 'Avalon Parking')],
    cafe: cafes,
    'Gander Mall': [far],
    'near and far': [cafes[0], far],
    Zorblax: [],
    home: cafes,
  }
  const queries = Object.keys(found)
  const { outputs } = await turn([does(...queries.map((q) => search(q, 'destination')))], { find: (text) => found[text] })
  assert.deepEqual(outputs.slice(0, 6).map((o) => [o.match, o.places.length]), [['one', 1], ['several', 2], ['far', 1], ['one', 1], ['none', 0], ['none', 0]])
})

it('offers only places confirmed to have accessible parking when asked', async () => {
  const find = () => [cafes[0], place('g-ok', 'Rocket Bakery', 47.56, -52.71, { wheelchairParking: true })]
  const { outputs } = await turn([does(search('cafe', 'destination', { wheelchairParking: true }))], { find })
  assert.deepEqual(outputs[0].places.map((p: { name: string }) => p.name), ['Rocket Bakery'])
})

it('works out when the trip arrives, and how early or late that is', async () => {
  // 20 minutes of driving and one 15 minute stop, from 2:05 pm.
  const plan = async (times: object) => (await turn([does(update(times))], { draft: { destination: mall, stops: [irving] } })).outputs[0]
  const { stops, drive } = await plan({})
  assert.deepEqual(stops, [{ id: 'p2', name: 'Irving', minutes: 15, isEstimate: true }])
  assert.deepEqual(drive, { driveMinutes: 20, km: 20, totalMinutes: 35, arrives: '2:40 PM' })
  assert.deepEqual((await plan({ arriveBy: '3 pm' })).drive, { driveMinutes: 20, km: 20, totalMinutes: 35, arrives: '3:00 PM', leaveBy: '2:25 PM' })
  assert.deepEqual((await plan({ arriveBy: 'in 10 minutes' })).drive, { driveMinutes: 20, km: 20, totalMinutes: 35, arrives: '2:40 PM', lateMinutes: 25 })
  assert.equal((await plan({ leaveAt: '11:50 pm' })).drive.arrives, 'Fri, Dec 25, 12:25 AM')
})

it('does not count a place inside another as a second choice, unless that is the one they asked for', async () => {
  const court = place('g-court', 'Avalon Mall Food Court', 47.561)
  const found: Record<string, typeof cafes> = {
    'Avalon Mall': [place('g-mall', 'Avalon Mall'), court],
    'Food Court': [place('g-mall', 'Avalon Mall'), court],
    'Tim Hortons': [place('g-tim1', 'Tim Hortons'), place('g-tim2', 'Tim Hortons', 47.561)],
  }
  const { outputs } = await turn([does(...Object.keys(found).map((q) => search(q, 'destination')))], { find: (text) => found[text] })
  assert.deepEqual(outputs.slice(0, 3).map((o) => o.match), ['one', 'several', 'several'])
})

it('refuses a place under a question it was not found for', async () => {
  const wrong = says('Which?', [{ slot: 'destination', question: 'Which mall?', placeIds: ['p1', 'p2'] }, { slot: 'stop', question: 'Which gas station?', placeIds: ['p1'] }])
  const { outputs } = await turn([does(search('cafe', 'destination')), wrong], { find: () => cafes })
  assert.match(outputs[1].error, /"p1" was found for the destination, not the stop/)
})

it('asks about a time that has passed, even when the model drops it or forgets', async () => {
  const { llm, requests } = scriptedLlm(does(update({ arriveBy: '1 pm' })), does(update({ arriveBy: null })), says('Done.'), says('Done.'))
  const { chat, state } = testAgent({ llm, draft: { destination: mall, stops: [] } })
  const { parts } = await chat('arrive before 1 pm')
  assert.match(JSON.stringify(requests[2].messages.at(-1)), /cannot be dropped/)
  assert.ok(state.draft?.arriveBy)
  assert.deepEqual(parts[1].type === 'place-choices' && parts[1].questions, [{ slot: 'time', question: '1:00 PM has passed. What time works instead?', places: [] }])
})
