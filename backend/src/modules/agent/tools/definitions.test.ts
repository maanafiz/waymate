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
describe('tool definitions the model receives', () => {
  it('has exactly the four tools', () => {
    assert.deepEqual(definitions.map((d) => d.name), ['search_places', 'ask_user', 'update_trip', 'show_trip'])
  })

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

  it('update_trip: every field optional', () => {
    const params = tool('update_trip').parameters as any
    assert.equal(params.required, undefined)
    assert.deepEqual(Object.keys(params.properties), ['start', 'destination', 'stops', 'leaveAt', 'leaveInMinutes', 'arriveBy', 'arriveInMinutes', 'vagueTime', 'day'])
  })

  it('show_trip: takes nothing', () => {
    assert.deepEqual((tool('show_trip').parameters as any).properties, {})
  })
})
