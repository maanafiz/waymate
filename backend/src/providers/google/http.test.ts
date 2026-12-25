import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { createLogger } from '../../core/logger.js'
import { PLACES_SERVICE, postJson } from './http.js'

describe('postJson', () => {
  afterEach(() => mock.restoreAll())
  const call = () =>
    postJson({ url: 'https://example.test', apiKey: 'test-key', headers: {}, body: {}, service: PLACES_SERVICE, log: createLogger({ level: 'silent' }) })
  /** Google answers with these statuses in turn, then with 200. */
  const google = (...statuses: number[]) =>
    mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }, { status: statuses.shift() ?? 200 }))

  it('gets an answer on the third try', async () => {
    const fetchMock = google(503, 429)
    assert.deepEqual(await call(), { ok: true })
    assert.equal(fetchMock.mock.callCount(), 3)
  })

  it('gives up after three tries', async () => {
    const fetchMock = google(503, 503, 503)
    await assert.rejects(call(), { status: 503, code: 'PROVIDER_UNAVAILABLE' })
    assert.equal(fetchMock.mock.callCount(), 3)
  })

  it('does not retry a bad request', async () => {
    const fetchMock = google(400)
    await assert.rejects(call(), { status: 502, code: 'PROVIDER_BAD_RESPONSE' })
    assert.equal(fetchMock.mock.callCount(), 1)
  })

  it('does not retry a call that ran out of time', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => {
      throw new DOMException('Too slow', 'TimeoutError')
    })
    await assert.rejects(call(), { status: 504, code: 'PROVIDER_TIMEOUT' })
    assert.equal(fetchMock.mock.callCount(), 1)
  })
})
