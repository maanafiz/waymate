import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ConfigError, loadConfig } from './env.js'

describe('loadConfig', () => {
  it('applies defaults and parses ROUTE_TRAFFIC', () => {
    const c = loadConfig({ DATABASE_URL: 'postgres://x', GOOGLE_MAPS_API_KEY: ' key ' })
    assert.equal(c.PORT, 3001)
    assert.equal(c.FRONTEND_ORIGIN, 'http://localhost:5173')
    assert.equal(c.GOOGLE_MAPS_API_KEY, 'key')
    assert.equal(c.ROUTE_TRAFFIC, false)
    assert.equal(loadConfig({ DATABASE_URL: 'postgres://x', GOOGLE_MAPS_API_KEY: 'k', ROUTE_TRAFFIC: 'true' }).ROUTE_TRAFFIC, true)
  })

  it('throws a ConfigError naming each missing field, instead of exiting', () => {
    assert.throws(
      () => loadConfig({}),
      (e: unknown) => e instanceof ConfigError && 'DATABASE_URL' in e.fieldErrors && 'GOOGLE_MAPS_API_KEY' in e.fieldErrors,
    )
  })
})
