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

  it('says search_places hands out ids, where to look per slot, and that results are not sorted by distance', () => {
    const { description } = tool('search_places')
    assert.match(description, /each with an id \(p1, p2, \.\.\.\)/)
    assert.match(description, /not sorted by distance/)
    assert.doesNotMatch(description, /nearest first/)
    assert.match(description, /alongRoute from the start to the destination/)
  })

  it('says where every place id must come from', () => {
    assert.match(field('search_places', ['near']), /"here"/)
    assert.match(field('search_places', ['alongRoute', 'to']), /"here"/)
    assert.match(field('ask_user', ['placeIds']), /Place ids \(p1, p2, \.\.\.\) from earlier tool results or the CONTEXT. Never made up/)
    for (const name of ['compute_route', 'ask_trip_times', 'propose_trip']) {
      assert.match(field(name, ['from']), ID_SOURCE)
      assert.match(field(name, ['to']), ID_SOURCE)
      assert.match(field(name, ['to']), /call search_places first/)
      assert.match(field(name, ['stops', '[]', 'id']), ID_SOURCE)
    }
  })

  it('says when the trip times card is for, and that times are passed as the person said them', () => {
    assert.match(tool('ask_trip_times').description, /only when a stop has no exact time or a time they mentioned is not exact/)
    assert.match(tool('propose_trip').description, /otherwise call ask_trip_times/)
    for (const name of ['compute_route', 'ask_trip_times', 'propose_trip']) {
      assert.match(field(name, ['day']), /Trips can only be planned for today/)
      assert.match(field(name, ['leaveInMinutes']), /The app works out the clock time/)
      assert.match(field(name, ['arriveInMinutes']), /The app works out the clock time/)
      assert.match(field(name, ['vagueTime']), /not exactly/)
      assert.match(field(name, ['stops', '[]', 'minutes']), /Leave out if they did not say, or said it vaguely/)
    }
  })
})
