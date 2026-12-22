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

  it('reads DEFAULT_AREA as "lat,lng", leaves it out when empty, and rejects anything else', () => {
    const base = { DATABASE_URL: 'postgres://x', GOOGLE_MAPS_API_KEY: 'k' }
    assert.equal(loadConfig(base).DEFAULT_AREA, undefined)
    assert.equal(loadConfig({ ...base, DEFAULT_AREA: '' }).DEFAULT_AREA, undefined)
    assert.deepEqual(loadConfig({ ...base, DEFAULT_AREA: ' 47.5, -52.7 ' }).DEFAULT_AREA, { lat: 47.5, lng: -52.7 })
    for (const bad of ['47.5', '91,0', '0,181', 'a,b', '1,2,3']) {
      assert.throws(() => loadConfig({ ...base, DEFAULT_AREA: bad }), (e: unknown) => e instanceof ConfigError && 'DEFAULT_AREA' in e.fieldErrors, bad)
    }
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
