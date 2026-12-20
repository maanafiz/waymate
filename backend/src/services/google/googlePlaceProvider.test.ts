import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

// env.ts exits without these; set them before the module loads. Nothing here calls Google or the database.
process.env.DATABASE_URL ||= 'postgres://test'
process.env.GOOGLE_MAPS_API_KEY ||= 'test-key'
const { googlePlaceProvider, googleSearchResponse, mapSearchResults, searchBody } = await import('./googlePlaceProvider.js')
const { UpstreamError } = await import('../../errors.js')

const stJohns = { lat: 47.5615, lng: -52.7126 }
const avalon = {
  id: 'ChIJavalon',
  displayName: { text: 'Avalon Mall' },
  formattedAddress: '48 Kenmount Rd, St. John\'s, NL A1B 1W3, Canada',
  location: { latitude: 47.5605, longitude: -52.7525 },
}

describe('searchBody', () => {
  it('sends a 50 km circle bias around near', () => {
    const body = searchBody({ text: 'cafe', near: stJohns })
    assert.deepEqual(body.locationBias, {
      circle: { center: { latitude: 47.5615, longitude: -52.7126 }, radius: 50_000 },
    })
    assert.equal(body.textQuery, 'cafe')
    assert.equal(body.pageSize, 5)
  })

  it('sends no bias without near', () => {
    assert.equal('locationBias' in searchBody({ text: 'cafe' }), false)
  })
})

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
})

describe('googlePlaceProvider.searchPlaces', () => {
  afterEach(() => mock.restoreAll())
  const reply = (body: unknown) => mock.method(globalThis, 'fetch', async () => Response.json(body))

  it('returns mapped places from a good reply, and sends the field mask', async () => {
    const fetchMock = reply({ places: [avalon] })
    const places = await googlePlaceProvider.searchPlaces({ text: 'avalon mall', near: stJohns })
    assert.deepEqual(places.map((p) => p.placeId), ['ChIJavalon'])
    const init = fetchMock.mock.calls[0].arguments[1] as RequestInit
    assert.match((init.headers as Record<string, string>)['X-Goog-FieldMask'], /places\.location/)
  })

  it('turns a malformed Google reply into a 502 PROVIDER_BAD_RESPONSE', async () => {
    mock.method(console, 'error', () => {})
    reply({ places: 'not a list' })
    await assert.rejects(googlePlaceProvider.searchPlaces({ text: 'cafe' }), (e: unknown) => {
      assert.ok(e instanceof UpstreamError)
      assert.equal(e.status, 502)
      assert.equal(e.code, 'PROVIDER_BAD_RESPONSE')
      return true
    })
  })

  it('reports its source as google', () => {
    assert.equal(googlePlaceProvider.source, 'google')
  })
})
