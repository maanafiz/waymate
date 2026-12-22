// What the model is told about each tool. A change here changes how the model behaves, so it should show in review.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fakePlaces, fakeRoutes } from '../agent.fake.js'
import { askUser } from './askUser.js'
import { computeRoute } from './computeRoute.js'
import { estimateStopDuration } from './estimateStopDuration.js'
import { geocodePlace } from './geocodePlace.js'
import { proposeTrip } from './proposeTrip.js'
import { createToolRegistry } from './registry.js'
import { searchNearbyPlaces } from './searchNearbyPlaces.js'

const routes = fakeRoutes().provider
const places = fakePlaces()
const { definitions } = createToolRegistry([
  geocodePlace(places),
  searchNearbyPlaces(places, routes),
  askUser('fake'),
  estimateStopDuration(),
  computeRoute(routes),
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
  it('has exactly the six tools', () => {
    assert.deepEqual(definitions.map((d) => d.name), [
      'geocode_place',
      'search_nearby_places',
      'ask_user',
      'estimate_stop_duration',
      'compute_route',
      'propose_trip',
    ])
  })

  it('says geocode_place is how a named place gets an id', () => {
    const { description } = tool('geocode_place')
    assert.match(description, /each with an id \(p1, p2, \.\.\.\)/)
    assert.match(description, /needs an id from here before it can be a start, a stop or a destination/)
  })

  it('says where every place id must come from', () => {
    assert.match(field('search_nearby_places', ['destination']), ID_SOURCE)
    assert.match(field('search_nearby_places', ['destination']), /call geocode_place first/)
    assert.match(field('search_nearby_places', ['from']), /"here"/)
    assert.match(field('ask_user', ['placeIds']), /Place ids \(p1, p2, \.\.\.\) from earlier tool results or the CONTEXT. Never made up/)
    for (const name of ['compute_route', 'propose_trip']) {
      assert.match(field(name, ['from']), ID_SOURCE)
      assert.match(field(name, ['to']), ID_SOURCE)
      assert.match(field(name, ['to']), /call geocode_place first/)
      assert.match(field(name, ['stops', '[]', 'id']), ID_SOURCE)
    }
  })
})
