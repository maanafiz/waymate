import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

import { UpstreamError } from '../../core/errors.js'
import { createLogger } from '../../core/logger.js'
import { createGooglePlaceProvider, searchBody } from './googlePlaceProvider.js'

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
    assert.equal(body.pageSize, 5)
  })

  it('sends no bias without near', () => {
    assert.equal('locationBias' in searchBody({ text: 'cafe' }), false)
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
    assert.equal(headers['X-Goog-Api-Key'], 'test-key')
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
