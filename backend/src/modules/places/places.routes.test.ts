import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, describe, it } from 'node:test'
import { DEMO_USER } from '../../core/auth/demoUser.js'
import type { Pool } from '../../core/db/pool.js'
import { UpstreamError } from '../../core/errors.js'
import { createLogger } from '../../core/logger.js'
import { createApp } from '../../createApp.js'
import type { PlaceCandidate, PlaceProvider } from '../../providers/placeProvider.js'
import type { RouteProvider } from '../../providers/routeProvider.js'
import type { PlaceSearchRequest } from '../../shared/schemas.js'

// The whole app, built through the composition root with fakes: no database, no Google.
// The fake pool only answers the demo-user lookup that every /api request makes.
const fakePool = { query: async () => ({ rows: [{ id: DEMO_USER.id }] }) } as unknown as Pool
const unusedRoutes: RouteProvider = { computeRoute: async () => assert.fail('no routing in these tests') }

/** A place provider whose answer each test sets, and that records what it was asked. */
let answer: () => Promise<PlaceCandidate[]>
const calls: PlaceSearchRequest[] = []
const fakePlaces: PlaceProvider = {
  source: 'fake',
  searchPlaces: async (req) => {
    calls.push(req)
    return answer()
  },
  searchAlongRoute: async () => assert.fail('no route search in these tests'),
  addressAt: async () => assert.fail('no address lookup in these tests'),
}

const app = createApp({ config: { FRONTEND_ORIGIN: 'http://localhost' }, pool: fakePool, logger: createLogger({ level: 'silent' }), routeProvider: unusedRoutes, placeProvider: fakePlaces, llmProvider: null })
let base = ''
let server: ReturnType<typeof app.listen>
before(() => {
  server = app.listen(0)
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())
beforeEach(() => {
  calls.length = 0
  answer = async () => []
})

const search = (body: unknown) =>
  fetch(`${base}/api/places/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

describe('POST /api/places/search: bad input is a 400', () => {
  for (const [why, body] of [
    ['missing text', {}],
    ['text too short after trimming', { text: '  a  ' }],
    ['text too long', { text: 'x'.repeat(201) }],
    ['text not a string', { text: 42 }],
    ['latitude out of range', { text: 'cafe', near: { lat: 91, lng: 0 } }],
    ['near missing lng', { text: 'cafe', near: { lat: 47.5 } }],
  ] as const) {
    it(why, async () => {
      const res = await search(body)
      assert.equal(res.status, 400)
      const json = (await res.json()) as { error: { code: string } }
      assert.equal(json.error.code, 'VALIDATION_ERROR')
      assert.equal(calls.length, 0, 'the provider is never called with bad input')
    })
  }
})

describe('POST /api/places/search: through the place provider', () => {
  const place = { placeId: 'p1', name: 'Avalon Mall', address: '48 Kenmount Rd', lat: 47.56, lng: -52.75, distanceM: 3000 }
  const found = { ...place, wheelchairParking: true, type: 'shopping_mall' }

  it('returns { places, source } from the provider', async () => {
    answer = async () => [found]
    const res = await search({ text: '  avalon mall ', near: { lat: 47.56, lng: -52.71 } })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { places: [place], source: 'fake' })
    // The provider gets the checked input: text trimmed.
    assert.equal(calls[0].text, 'avalon mall')
  })

  it('returns an empty list when nothing matches', async () => {
    const res = await search({ text: 'zzzz' })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { places: [], source: 'fake' })
  })

  it('passes a provider outage through as 503 with the usual error shape', async () => {
    answer = async () => {
      throw new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true, 'The place search is not available right now')
    }
    const res = await search({ text: 'cafe' })
    assert.equal(res.status, 503)
    assert.deepEqual(await res.json(), {
      error: { code: 'PROVIDER_UNAVAILABLE', message: 'The place search is not available right now', details: { retryable: true } },
    })
  })
})
