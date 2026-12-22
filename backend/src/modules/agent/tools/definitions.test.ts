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
const ID_SOURCE = /place id \(p1, p2, \.\.\.\) from an earlier tool result or the CONTEXT/

describe('tool definitions the model receives', () => {
  it('has exactly the five tools', () => {
    assert.deepEqual(definitions.map((d) => d.name), ['search_places', 'ask_user', 'compute_route', 'ask_trip_times', 'propose_trip'])
  })

  it('search_places: when, where to look, what comes back, what not to assume', () => {
    const { description } = tool('search_places')
    assert.match(description, /Use it for every place in a trip that has no id yet/)
    assert.match(description, /for the destination, near the start/)
    assert.match(description, /alongRoute from the start to the destination/)
    assert.match(description, /each with an id \(p1, p2, \.\.\.\) you can use from your next step on/)
    assert.match(description, /Closed places are left out/)
    assert.match(description, /not sorted by distance/)
    assert.match(description, /straightLineKm, a straight line/)
    assert.match(description, /only where wheelchairParking is true/)
    assert.match(description, /nothing on opening hours/)
    assert.doesNotMatch(description, /nearest first/)
    // No search around the person without a location, and results without an area can be anywhere.
    assert.match(description, /for the start, only when startLocation is available, leave out near/)
    assert.match(description, /results can be anywhere, in any country/)
    // What to do with the results: none, one, several, and far away.
    assert.match(description, /no places, tell the person or try one clearer query; one clear match, use it without asking; several, let the person choose with ask_user/)
    assert.match(description, /clearly far from the trip .* is not what they mean/)
    assert.match(field('search_places', ['near']), /Not with alongRoute/)
    assert.match(field('search_places', ['alongRoute']), /Not with near/)
    assert.match(field('search_places', ['near']), /needs startLocation to be available/)
    // No silent "here": the start of an along-the-route search is always given.
    assert.ok((tool('search_places').parameters as any).properties.alongRoute.required.includes('from'))
    assert.equal((tool('search_places').parameters as any).properties.alongRoute.properties.from.default, undefined)
  })

  it('ask_user: when, several questions on one card, never a list in text, how the answer comes back', () => {
    const { description } = tool('ask_user')
    assert.match(description, /Use it whenever they must choose between places: a name that could mean more than one place, or several options for a stop/)
    assert.match(description, /Ask about every place you can ask about now, together, one question per slot; they are shown in slot order \(start, destination, stops\)/)
    assert.match(description, /Ask about stops only once the destination is settled/)
    assert.match(description, /Never list places in your text for them to choose from/)
    assert.match(description, /not for times|Not for times \(use ask_trip_times\)/)
    assert.match(description, /This ends your turn and returns nothing now/)
    assert.match(description, /CONTEXT as chosenPlaces \(slot and id\)/)
    assert.match(description, /they may answer in words instead/)
    assert.match(field('ask_user', ['questions', '[]', 'question']), /names the slot/)
    assert.match(field('ask_user', ['questions', '[]', 'slot']), /"start", "destination" or "stop"/)
    assert.match(field('ask_user', ['questions', '[]', 'stopIndex']), /For a stop only/)
  })

  it('compute_route: when, what comes back, and that the numbers are not the model\'s to change', () => {
    const { description } = tool('compute_route')
    assert.match(description, /does not end your turn/)
    assert.match(description, /isEstimate: true where the person gave no time/)
    assert.match(description, /spareMinutes or lateMinutes/)
    assert.match(description, /timeNotSettled means/)
    assert.match(description, /Do not change these numbers or work out your own/)
    assert.match(description, /CONTEXT confirmedTimes\) override what you pass/)
    assert.match(description, /no driving route between the places, it returns an error/)
  })

  it('ask_trip_times: only when a time is missing, that it ends the turn, and that confirmed times win', () => {
    const { description } = tool('ask_trip_times')
    assert.match(description, /only once the start, the destination and every stop are settled places/)
    assert.match(description, /only when a stop has no exact time or a time they mentioned is not exact/)
    assert.match(description, /otherwise call propose_trip/)
    assert.match(description, /This ends your turn and returns nothing now/)
    assert.match(description, /confirmedTimes, and override what you pass/)
    assert.match(description, /Do not guess a time they did not say/)
  })

  it('propose_trip: when, that it refuses unsettled times, ends the turn and never saves', () => {
    const { description } = tool('propose_trip')
    assert.match(description, /otherwise it refuses and tells you to call ask_trip_times/)
    assert.match(description, /This ends your turn/)
    assert.match(description, /You cannot save or start the trip/)
  })

  it('says where every place id must come from, and that "here" works in every slot', () => {
    assert.match(field('search_places', ['near']), ID_SOURCE)
    assert.match(field('search_places', ['alongRoute', 'to']), /"here"/)
    assert.match(field('ask_user', ['questions', '[]', 'placeIds']), /Place ids \(p1, p2, \.\.\.\) from earlier tool results or the CONTEXT. Never made up/)
    for (const name of ['compute_route', 'ask_trip_times', 'propose_trip']) {
      assert.match(field(name, ['from']), ID_SOURCE)
      assert.match(field(name, ['to']), ID_SOURCE)
      assert.match(field(name, ['to']), /"here"/)
      assert.match(field(name, ['to']), /call search_places first/)
      assert.match(field(name, ['stops', '[]', 'id']), ID_SOURCE)
      assert.match(field(name, ['stops', '[]', 'id']), /"here"/)
    }
  })

  it('says times are passed as the person said them, today only', () => {
    for (const name of ['compute_route', 'ask_trip_times', 'propose_trip']) {
      assert.match(field(name, ['day']), /Trips can only be planned for today/)
      assert.match(field(name, ['leaveInMinutes']), /The app works out the clock time/)
      assert.match(field(name, ['arriveInMinutes']), /The app works out the clock time/)
      assert.match(field(name, ['vagueTime']), /not exactly/)
      assert.match(field(name, ['stops', '[]', 'minutes']), /Leave out if they did not say, or said it vaguely/)
      assert.match(field(name, ['stops', '[]', 'kind']), /Only sets the estimate/)
    }
  })
})
