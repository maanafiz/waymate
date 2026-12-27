import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

import { UpstreamError } from '../../core/errors.js'
import { createLogger } from '../../core/logger.js'
import { alongRouteBody, createGooglePlaceProvider, searchBody } from './googlePlaceProvider.js'

// No real network: fetch is mocked per test.
const googlePlaceProvider = createGooglePlaceProvider({ apiKey: 'test-key', log: createLogger({ level: 'silent' }) })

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
    assert.equal(body.pageSize, 10)
  })

  it('sends no bias without near', () => {
    assert.equal('locationBias' in searchBody({ text: 'cafe' }), false)
  })

  it('asks for the closest first only for the nearest, and only with a point to measure from', () => {
    assert.equal(searchBody({ text: 'gas station', near: stJohns, nearest: true }).rankPreference, 'DISTANCE')
    assert.equal('rankPreference' in searchBody({ text: 'gas station', near: stJohns }), false)
    assert.equal('rankPreference' in searchBody({ text: 'gas station', nearest: true }), false)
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
    const headers = init.headers as Record<string, string>
    assert.match(headers['X-Goog-FieldMask'], /places\.location/)
    assert.match(headers['X-Goog-FieldMask'], /places\.primaryType/)
    assert.match(headers['X-Goog-FieldMask'], /places\.businessStatus/)
    assert.equal(headers['X-Goog-Api-Key'], 'test-key')
  })

  it('searches along a route with the path as an encoded polyline and no location bias', async () => {
    const fetchMock = reply({ places: [{ ...avalon, accessibilityOptions: { wheelchairAccessibleParking: true } }, { ...avalon, id: 'b' }] })
    // The example from Google's polyline algorithm page.
    const path = [
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ]
    const places = await googlePlaceProvider.searchAlongRoute({ text: 'fuel', path, near: stJohns })
    const init = fetchMock.mock.calls[0].arguments[1] as RequestInit
    const body = JSON.parse(init.body as string)
    assert.deepEqual(body, alongRouteBody({ text: 'fuel', path }))
    assert.equal(body.searchAlongRouteParameters.polyline.encodedPolyline, '_p~iF~ps|U_ulLnnqC_mqNvxq`@')
    assert.equal('locationBias' in body, false)
    assert.match((init.headers as Record<string, string>)['X-Goog-FieldMask'], /places\.accessibilityOptions/)
    assert.deepEqual(places.map((p) => p.wheelchairParking), [true, null])
    assert.ok(places[0].distanceM! > 0)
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
