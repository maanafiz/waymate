// What the model is told about each tool. A change here changes how the model behaves, so it should show in review.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fakePlaces, fakeRoutes } from '../agent.fake.js'
import { askTripTimes } from './askTripTimes.js'
import { askUser } from './askUser.js'
import { computeRoute } from './computeRoute.js'
import { proposeTrip } from './proposeTrip.js'
import { createToolRegistry } from './registry.js'
import { searchPlaces } from './searchPlaces.js'

const routes = fakeRoutes().provider
const places = fakePlaces()
const { definitions } = createToolRegistry([
  searchPlaces(places, routes),
  askUser('fake'),
  computeRoute(routes),
  askTripTimes(),
  proposeTrip(routes),
])
const tool = (name: string) => definitions.find((d) => d.name === name) ?? assert.fail(`no tool ${name}`)
const field = (name: string, path: string[]) => {
  let node: any = tool(name).parameters
  for (const key of path) node = key === '[]' ? node.items : node.properties[key]
  return String(node.description ?? '')
}
// The approved text, word for word: a change to what the model is told should be a deliberate edit here too.
const DESCRIPTIONS: Record<string, string> = {
  search_places:
    "Find real places for the trip. Use it for every place that has no id yet. Pass the query as the person said it, whether it is a name or a type of place, the slot it is for, and the ids of the trip's start and destination if you have them. Returns up to 5 places, each with an id you can use from your next step, a name, an address and straightLineKm. Then: none, tell them or try one clearer query; one clear match, use it; several, ask_user; one clearly in another city or country, leave it out, and ask which area if none is left. Do not assume: results are not sorted by distance; straightLineKm is a straight line, not by road; wheelchair parking only where wheelchairParking is true; there is nothing on opening hours or how busy a place is.",
  ask_user:
    'Let the person choose places by tapping, all on one card. Use it whenever they must choose between places: an unclear name, or several options. Ask every question you can now, one per slot. Never list places in your text for them to pick from. Not for times. Pass, for each question, the slot (and stopIndex for a stop), a short question that names the slot, and 1 to 5 ids of places you have seen. Returns nothing now: this ends your turn. Their picks come with their next message, as CONTEXT chosenPlaces. Do not assume they pick: they may reply in words.',
  compute_route:
    "Work out the drive for a trip: drive time, road distance, and when it arrives. Use it to answer how long, how far or when, and to check a plan. It shows the person nothing and does not end your turn. Pass the trip and the times they said; confirmedTimes override them. Returns driveMinutes, km, legs, stops with their minutes (isEstimate where they gave no time), totalMinutes, leave, arrival, and spareMinutes or lateMinutes. timeNotSettled means a time was vague, so it assumed leaving now; problem says what to ask them. If there is no driving route, it returns an error. Do not assume: repeat these numbers and never work out your own. Arrival is unknown without the person's local time.",
  ask_trip_times:
    'Show a card for the person to set the times still missing. Use it once every place is settled, when a stop has no exact time or a time they mentioned is vague; otherwise call propose_trip. Pass the trip and every time they said. Returns nothing now: this ends your turn. Their confirmed times come as CONTEXT confirmedTimes and override what you pass. Do not guess a time they did not say.',
  propose_trip:
    'Show the finished trip as a card they can start. Use it once every place is settled, every stop has an exact time and any time they mentioned is exact; otherwise it refuses and tells you to call ask_trip_times. A late plan is fine: the card shows how late. Pass the trip and the times they said; confirmedTimes override them. Returns nothing more: this ends your turn. The card shows the stops with their minutes, and when to leave and arrive when known. If there is no driving route, it returns an error: say so and ask what to change. Do not assume you can save or start the trip: the person does, from the card.',
}

const TRIP_FIELDS: [string[], string][] = [
  [['start'], `The trip's start: "here" (only when startLocation is available) or a place id`],
  [['stops'], 'Stops on the way, in order'],
  [['stops', '[]', 'id'], 'A place id, or "here" (only when startLocation is available). Never made up'],
  [['stops', '[]', 'kind'], 'What the stop is for; sets the estimate when no time was given'],
  [['stops', '[]', 'minutes'], 'Exact minutes they said ("half an hour" is 30); leave out if they did not say, or said it vaguely'],
  [['destination'], `The trip's destination: a place id, or "here" (only when startLocation is available)`],
  [['leaveAt'], '24-hour HH:mm, only if said exactly; "at 3" is the next 3 o\'clock'],
  [['arriveBy'], '24-hour HH:mm, only if said exactly; "by 4" is the next 4 o\'clock'],
  [['leaveInMinutes'], 'If they said "in N minutes"; the app works out the clock time'],
  [['arriveInMinutes'], 'If they said "in N minutes"; the app works out the clock time'],
  [['vagueTime', 'about'], '"leave" or "arrive": what the vague time is for'],
  [['vagueTime', 'said'], 'Their exact words'],
  [['day'], '"other" if they mean another day; trips are for today only'],
]

describe('tool definitions the model receives', () => {
  it('has exactly the five tools', () => {
    assert.deepEqual(definitions.map((d) => d.name), ['search_places', 'ask_user', 'compute_route', 'ask_trip_times', 'propose_trip'])
  })

  for (const [name, text] of Object.entries(DESCRIPTIONS)) {
    it(`${name}: the approved description`, () => {
      assert.equal(tool(name).description, text)
    })
  }

  it('search_places: the approved fields, and no near or alongRoute', () => {
    assert.equal(field('search_places', ['query']), 'As the person said it, e.g. "Avalon Mall", "gas station"')
    assert.equal(
      field('search_places', ['placeIs']),
      '"name" for one specific place or address (e.g. "Avalon Mall", "25 Wadland Crescent"); "type" for a kind of place, or a chain or brand with many branches (e.g. "gas station", "salon", "Tim Hortons", "Irving")',
    )
    assert.equal(field('search_places', ['slot']), 'The part of the trip it is for: "start", "destination" or "stop"')
    assert.equal(field('search_places', ['start']), 'The id you already have for the trip\'s start (a place id, or "here" only when startLocation is available)')
    assert.equal(field('search_places', ['destination']), 'The id you already have for the trip\'s destination (a place id, or "here" only when startLocation is available)')
    assert.equal(field('search_places', ['wheelchairParking']), 'Only places confirmed to have wheelchair-accessible parking')
    const params = tool('search_places').parameters as any
    assert.deepEqual(Object.keys(params.properties), ['query', 'placeIs', 'slot', 'start', 'destination', 'wheelchairParking'])
    assert.deepEqual(params.required.sort(), ['placeIs', 'query', 'slot'])
  })

  it('ask_user: up to nine questions, ids never made up', () => {
    const params = tool('ask_user').parameters as any
    assert.equal(params.properties.questions.maxItems, 9)
    assert.match(field('ask_user', ['questions', '[]', 'placeIds']), /Never made up/)
  })

  it('the trip tools share the approved field descriptions', () => {
    for (const name of ['compute_route', 'ask_trip_times', 'propose_trip']) {
      for (const [path, text] of TRIP_FIELDS) assert.equal(field(name, path), text, `${name} ${path.join('.')}`)
    }
  })
})
