import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createPlaceRegistry } from './placeRegistry.js'

const at = (placeId: string, name = placeId) => ({ placeId, name, address: '', lat: 47, lng: -52 })

describe('place registry', () => {
  it('gives the same place one id, and knows no id it did not hand out', () => {
    const places = createPlaceRegistry()
    assert.equal(places.add(at('a')), 'p1')
    assert.equal(places.add(at('b')), 'p2')
    assert.equal(places.add(at('a')), 'p1')
    assert.equal(places.get('p3'), undefined)
    assert.equal(places.get('here'), undefined)
    assert.equal(places.location, undefined)
  })

  it('lists the places used last first, starting with the client’s order', () => {
    const places = createPlaceRegistry(undefined, [at('a'), at('b'), at('c')])
    assert.deepEqual(places.recent(2).map((p) => p.placeId), ['a', 'b'])
    places.get('p3')
    places.add(at('d'))
    assert.deepEqual(places.recent(10).map((p) => p.placeId), ['d', 'c', 'a', 'b'])
  })

  it('cuts names and addresses to what the client may send back', () => {
    const places = createPlaceRegistry()
    places.add({ ...at('a', 'n'.repeat(300)), address: 'x'.repeat(600) })
    places.add(at('b', '  '))
    const [second, first] = places.recent(2)
    assert.equal(first.name.length, 200)
    assert.equal(first.address.length, 500)
    assert.equal(second.name, 'Unnamed place')
  })
})
