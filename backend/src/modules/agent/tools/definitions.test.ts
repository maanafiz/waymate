// What the model is told about each tool. A change here changes how the model behaves, so it should show in review.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fakePlaces, fakeRoutes } from '../agent.fake.js'
import { askUser } from './askUser.js'
import { createToolRegistry } from './registry.js'
import { searchPlaces } from './searchPlaces.js'
import { showTrip } from './showTrip.js'
import { updateTrip } from './updateTrip.js'

const routes = fakeRoutes().provider
const places = fakePlaces()
const { definitions } = createToolRegistry([
  searchPlaces(places, routes),
  askUser('fake'),
  updateTrip(routes),
  showTrip(routes),
])
const tool = (name: string) => definitions.find((d) => d.name === name) ?? assert.fail(`no tool ${name}`)
const field = (name: string, path: string[]) => {
  let node: any = tool(name).parameters
  for (const key of path) {
    // A field that can be null is a choice of its type or null: the description sits on the choice, the fields in its type.
    if (node.anyOf) node = node.anyOf[0]
    node = key === '[]' ? node.items : node.properties[key]
  }
  return String(node.description ?? '')
}
// The approved text, word for word: a change to what the model is told should be a deliberate edit here too.
const DESCRIPTIONS: Record<string, string> = {
  search_places:
    'Find real places for the trip. Use it for every place that has no id yet. Pass the query as the person said it, whether it is a name or a type of place, and the slot it is for. A type of stop is searched along the route between the start and destination set with update_trip, and a type of destination around the start. Returns match, and up to 5 places, each with an id you can use from your next step, a name, an address, straightLineKm and a suggested purpose; note says when the search could not look where it should, or found only places far away. Then: match one, use it; several, ask_user; none, tell them or try one clearer query, or ask which area when note says the matches were far away. Do not assume: results are not sorted by distance; straightLineKm is a straight line, not by road; wheelchair parking only where wheelchairParking is true; there is nothing on opening hours or how busy a place is.',
  ask_user:
    'Let the person choose places by tapping, all on one card. Use it whenever they must choose between places: an unclear name, or several options. Ask every question you can now, one per slot. Never list places in your text for them to pick from. Pass, for each question, the slot (and stopIndex for a stop), a short question that names the slot, and 1 to 5 ids of places you have seen. Returns nothing now: this ends your turn. Their picks come with their next message, as CONTEXT chosenPlaces. Do not assume they pick: they may reply in words.',
  update_trip:
    "Record what the person settled in the trip, then check it: the start, the destination, the stops and the times they said. Use it for each place once it is settled and for every time they say. Pass only what changes: a field you leave out is kept, null clears it, and stops replaces the whole list. It shows the person nothing and does not end your turn. Returns the trip, missing (what must be set before show_trip), toConfirm (what the trip times card will ask: stops whose time is an estimate, and a vague time), and once the start and destination are set: driveMinutes, km, legs, stopMinutes, totalMinutes, leave, arrival, and spareMinutes or lateMinutes. problem says what to ask them. If there is no driving route, it returns an error. Do not assume: repeat these numbers and never work out your own. Arrival is unknown without the person's local time.",
  show_trip:
    'Show the trip to the person as a card. Use it when update_trip shows nothing missing. It shows the trip times card while a stop has no time or a time they mentioned is vague, otherwise the trip card they can start; a late plan is fine, the card shows how late. Takes nothing: it shows the trip as update_trip left it. Returns nothing now: this ends your turn. Confirmed times come with their next message, already in currentTrip. If the start or destination is not set, a time has passed or there is no driving route, it returns an error: say so and ask what to change. Do not assume you can save or start the trip: the person does, from the card.',
}

const SAID = 'as H:mm, with am or pm if they said it (e.g. "3:00", "3:30 pm", "15:30"); only if said exactly. Without am or pm, the app takes the soonest such time still ahead today'

const TRIP_FIELDS: [string[], string][] = [
  [['start'], `The trip's start: a place id, or "here" (only when startLocation is available)`],
  [['destination'], `The trip's destination: a place id, or "here" (only when startLocation is available)`],
  [['stops'], 'Every stop on the way, in order: this list replaces the stops. A stop sent again keeps its purpose and minutes unless you change them'],
  [['stops', '[]', 'id'], 'A place id, or "here" (only when startLocation is available). Never made up'],
  [['stops', '[]', 'purpose'], 'What the stop is for; sets the estimate when no time was given. A search result suggests one'],
  [['stops', '[]', 'minutes'], 'Exact minutes they said ("half an hour" is 30); leave out if they did not say, or said it vaguely'],
  [['leaveAt'], `When they leave, ${SAID}`],
  [['leaveInMinutes'], 'If they said "in N minutes" (0 is now); the app works out the clock time'],
  [['arriveBy'], `When they must arrive, ${SAID}`],
  [['arriveInMinutes'], 'If they said "in N minutes"; the app works out the clock time'],
  [['vagueTime'], 'A time they mentioned vaguely ("this afternoon", "around 4")'],
  [['vagueTime', 'about'], '"leave" or "arrive": what the vague time is for'],
  [['vagueTime', 'said'], 'Their exact words'],
  [['day'], '"other" if they mean another day; trips are for today only'],
]

describe('tool definitions the model receives', () => {
  it('has exactly the four tools', () => {
    assert.deepEqual(definitions.map((d) => d.name), ['search_places', 'ask_user', 'update_trip', 'show_trip'])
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
    assert.equal(field('search_places', ['wheelchairParking']), 'Only places confirmed to have wheelchair-accessible parking')
    const params = tool('search_places').parameters as any
    assert.deepEqual(Object.keys(params.properties), ['query', 'placeIs', 'slot', 'wheelchairParking'])
    assert.deepEqual(params.required.sort(), ['placeIs', 'query', 'slot'])
  })

  it('ask_user: up to nine questions, ids never made up', () => {
    const params = tool('ask_user').parameters as any
    assert.equal(params.properties.questions.maxItems, 9)
    assert.match(field('ask_user', ['questions', '[]', 'placeIds']), /Never made up/)
  })

  it('update_trip: every field optional, with the approved descriptions', () => {
    const params = tool('update_trip').parameters as any
    assert.equal(params.required, undefined)
    for (const [path, text] of TRIP_FIELDS) assert.equal(field('update_trip', path), text, path.join('.'))
  })

  it('show_trip: takes nothing', () => {
    assert.deepEqual((tool('show_trip').parameters as any).properties, {})
  })
})
