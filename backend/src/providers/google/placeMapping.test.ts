import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { googleSearchResponse, mapSearchResults } from './placeMapping.js'

// Pure mapping: no env, no network.
const stJohns = { lat: 47.5615, lng: -52.7126 }
const avalon = {
  id: 'ChIJavalon',
  displayName: { text: 'Avalon Mall' },
  formattedAddress: '48 Kenmount Rd, St. John\'s, NL A1B 1W3, Canada',
  location: { latitude: 47.5605, longitude: -52.7525 },
}

describe('mapSearchResults', () => {
  it('maps a Google place to our shape, with straight-line distance from near', () => {
    const [p] = mapSearchResults(googleSearchResponse.parse({ places: [avalon] }), stJohns)
    assert.equal(p.placeId, 'ChIJavalon')
    assert.equal(p.name, 'Avalon Mall')
    assert.equal(p.address, avalon.formattedAddress)
    assert.equal(p.lat, 47.5605)
    assert.equal(p.lng, -52.7525)
    // About 3 km west of downtown.
    assert.ok(p.distanceM! > 2_800 && p.distanceM! < 3_200, `distance ${p.distanceM}`)
  })

  it('gives a null distance without near', () => {
    const [p] = mapSearchResults(googleSearchResponse.parse({ places: [avalon] }))
    assert.equal(p.distanceM, null)
  })

  it('drops places with no location, id or name, and keeps Google\'s order', () => {
    const raw = googleSearchResponse.parse({
      places: [
        { ...avalon, id: 'a' },
        { ...avalon, id: 'no-location', location: undefined },
        { ...avalon, id: undefined },
        { ...avalon, id: 'no-name', displayName: undefined },
        { ...avalon, id: 'b' },
      ],
    })
    assert.deepEqual(mapSearchResults(raw).map((p) => p.placeId), ['a', 'b'])
  })

  it('returns an empty list when Google finds nothing', () => {
    assert.deepEqual(mapSearchResults(googleSearchResponse.parse({})), [])
  })

  it('returns at most 5 places', () => {
    const raw = googleSearchResponse.parse({ places: Array.from({ length: 8 }, (_, i) => ({ ...avalon, id: `p${i}` })) })
    assert.equal(mapSearchResults(raw).length, 5)
  })

  it('leaves out transit stops that share a name with the place', () => {
    const raw = googleSearchResponse.parse({
      places: [
        { ...avalon, id: 'mall', primaryType: 'shopping_mall' },
        { ...avalon, id: 'stop', displayName: { text: 'Avalon Mall' }, primaryType: 'bus_stop' },
        { ...avalon, id: 'station', primaryType: 'transit_station' },
        { ...avalon, id: 'untyped' },
      ],
    })
    assert.deepEqual(mapSearchResults(raw, undefined, 'Avalon Mall').map((p) => p.placeId), ['mall', 'untyped'])
  })

  it('keeps transit stops when the search asks for them', () => {
    const raw = googleSearchResponse.parse({
      places: [
        { ...avalon, id: 'mall', primaryType: 'shopping_mall' },
        { ...avalon, id: 'stop', primaryType: 'bus_stop' },
      ],
    })
    assert.deepEqual(mapSearchResults(raw, undefined, 'bus stop Avalon Mall').map((p) => p.placeId), ['mall', 'stop'])
  })

  it('still returns at most 5 after leaving transit out', () => {
    const raw = googleSearchResponse.parse({
      places: [
        { ...avalon, id: 's1', primaryType: 'bus_stop' },
        ...Array.from({ length: 8 }, (_, i) => ({ ...avalon, id: `p${i}`, primaryType: 'store' })),
      ],
    })
    assert.deepEqual(mapSearchResults(raw, undefined, 'Avalon Mall').map((p) => p.placeId), ['p0', 'p1', 'p2', 'p3', 'p4'])
  })

  it('leaves out places closed for good, keeps places closed for now marked, and keeps places with no status', () => {
    const raw = googleSearchResponse.parse({
      places: [
        { ...avalon, id: 'open', businessStatus: 'OPERATIONAL' },
        { ...avalon, id: 'gone', businessStatus: 'CLOSED_PERMANENTLY' },
        // Seasonal, like Cape Spear in winter: still somewhere to drive to.
        { ...avalon, id: 'shut', businessStatus: 'CLOSED_TEMPORARILY' },
        { ...avalon, id: 'unknown' },
      ],
    })
    const mapped = mapSearchResults(raw, undefined, 'Avalon Mall')
    assert.deepEqual(mapped.map((p) => p.placeId), ['open', 'shut', 'unknown'])
    assert.deepEqual(mapped.map((p) => p.temporarilyClosed), [undefined, true, undefined])
  })

  it('still returns at most 5 after leaving closed places out', () => {
    const raw = googleSearchResponse.parse({
      places: [
        { ...avalon, id: 'gone', businessStatus: 'CLOSED_PERMANENTLY' },
        ...Array.from({ length: 8 }, (_, i) => ({ ...avalon, id: `p${i}`, businessStatus: 'OPERATIONAL' })),
      ],
    })
    assert.deepEqual(mapSearchResults(raw).map((p) => p.placeId), ['p0', 'p1', 'p2', 'p3', 'p4'])
  })
})
