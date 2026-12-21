import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

import { createLogger } from '../../core/logger.js'
import { googleAddressAt } from './googleGeocode.js'

// No real network: fetch is mocked per test.
const here = { lat: 47.5615, lng: -52.7126 }
const lookUp = () => googleAddressAt({ position: here, apiKey: 'test-key', log: createLogger({ level: 'silent' }) })
const street = {
  formatted_address: "48 Kenmount Rd, St. John's, NL A1B 1W3, Canada",
  address_components: [
    { short_name: '48', types: ['street_number'] },
    { short_name: 'Kenmount Rd', types: ['route'] },
  ],
}
const plusCode = { formatted_address: 'H7QP+XX St. John\'s, NL, Canada', address_components: [] }

describe('googleAddressAt', () => {
  afterEach(() => mock.restoreAll())
  const reply = (body: unknown, status = 200) => mock.method(globalThis, 'fetch', async () => Response.json(body, { status }))

  it('gives the short street address, skipping results without a street', async () => {
    const fetchMock = reply({ status: 'OK', results: [plusCode, street] })
    assert.equal(await lookUp(), '48 Kenmount Rd')
    const url = new URL(String(fetchMock.mock.calls[0].arguments[0]))
    assert.equal(url.searchParams.get('latlng'), '47.5615,-52.7126')
    assert.equal(url.searchParams.get('key'), 'test-key')
  })

  it('falls back to the full address', async () => {
    reply({ status: 'OK', results: [plusCode] })
    assert.equal(await lookUp(), plusCode.formatted_address)
  })

  it('gives null, and never throws, when Google cannot answer', async () => {
    for (const [body, status] of [
      [{ status: 'REQUEST_DENIED', results: [] }, 200],
      [{ status: 'ZERO_RESULTS', results: [] }, 200],
      [{ nonsense: true }, 200],
      [{}, 500],
    ] as const) {
      reply(body, status)
      assert.equal(await lookUp(), null)
      mock.restoreAll()
    }
    mock.method(globalThis, 'fetch', async () => Promise.reject(new TypeError('offline')))
    assert.equal(await lookUp(), null)
  })
})
