import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ConfigError, loadConfig } from './config.js'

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

  it('rejects a DATABASE_URL or FRONTEND_ORIGIN that is not the right kind of URL', () => {
    for (const [field, value] of [
      ['DATABASE_URL', 'localhost:5432/waymate'],
      ['DATABASE_URL', 'mysql://localhost/waymate'],
      ['FRONTEND_ORIGIN', 'localhost:5173'],
      ['FRONTEND_ORIGIN', 'ftp://example.com'],
    ] as const) {
      assert.throws(
        () => loadConfig({ DATABASE_URL: 'postgres://x', GOOGLE_MAPS_API_KEY: 'k', [field]: value }),
        (e: unknown) => e instanceof ConfigError && field in e.fieldErrors,
        `${field}=${value}`,
      )
    }
  })

  it('accepts the values in .env.example and a hosted postgresql:// URL', () => {
    const c = loadConfig({
      DATABASE_URL: 'postgres://waymate:waymate@localhost:5433/waymate',
      FRONTEND_ORIGIN: 'http://localhost:5173',
      GOOGLE_MAPS_API_KEY: 'k',
    })
    assert.equal(c.LOG_LEVEL, 'info')
    assert.equal(c.LOG_PRETTY, false)
    loadConfig({ DATABASE_URL: 'postgresql://u:p@db.example.com/waymate?sslmode=require', FRONTEND_ORIGIN: 'https://waymate.vercel.app', GOOGLE_MAPS_API_KEY: 'k' })
  })
})
