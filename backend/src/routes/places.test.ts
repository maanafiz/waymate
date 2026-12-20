import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, afterEach, before, describe, it, mock } from 'node:test'
import express from 'express'

// env.ts exits without these; set them before the modules load. Bad input fails before any Google call.
process.env.DATABASE_URL ||= 'postgres://test'
process.env.GOOGLE_MAPS_API_KEY ||= 'test-key'
const { placesRouter } = await import('./places.js')
const { errorHandler } = await import('../middleware/errorHandler.js')
const { placeProvider } = await import('../services/currentProvider.js')
const { UpstreamError } = await import('../errors.js')

// Only the places router and the error handler: the full app needs the database for the demo user.
const app = express()
app.use(express.json())
app.use('/api/places', placesRouter)
app.use(errorHandler)

let base = ''
let server: ReturnType<typeof app.listen>
before(() => {
  server = app.listen(0)
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())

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
    })
  }
})

describe('POST /api/places/search: through the place provider', () => {
  afterEach(() => mock.restoreAll())
  const place = { placeId: 'p1', name: 'Avalon Mall', address: '48 Kenmount Rd', lat: 47.56, lng: -52.75, distanceM: 3000 }

  it('returns { places, source } from the provider', async () => {
    const stub = mock.method(placeProvider, 'searchPlaces', async () => [place])
    const res = await search({ text: '  avalon mall ', near: { lat: 47.56, lng: -52.71 } })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { places: [place], source: 'google' })
    // The provider gets the checked input: text trimmed.
    assert.equal((stub.mock.calls[0].arguments[0] as { text: string }).text, 'avalon mall')
  })

  it('returns an empty list when nothing matches', async () => {
    mock.method(placeProvider, 'searchPlaces', async () => [])
    const res = await search({ text: 'zzzz' })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { places: [], source: 'google' })
  })

  it('passes a provider outage through as 503 with the usual error shape', async () => {
    mock.method(placeProvider, 'searchPlaces', async () => {
      throw new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true, 'The place search is not available right now')
    })
    const res = await search({ text: 'cafe' })
    assert.equal(res.status, 503)
    assert.deepEqual(await res.json(), {
      error: { code: 'PROVIDER_UNAVAILABLE', message: 'The place search is not available right now', details: { retryable: true } },
    })
  })
})
