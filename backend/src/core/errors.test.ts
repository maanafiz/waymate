import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { Writable } from 'node:stream'
import { after, before, describe, it } from 'node:test'
import express from 'express'
import { pino } from 'pino'
import { AppError, NoRouteError, notFound, UpstreamError } from './errors.js'
import { createRequestLogger } from './logger.js'
import { errorHandler } from './http/errorHandler.js'

describe('error hierarchy', () => {
  it('UpstreamError and NoRouteError are AppErrors with their status, code and details', () => {
    const up = new UpstreamError(504, 'PROVIDER_TIMEOUT', true, 'The place search took too long to answer')
    assert.ok(up instanceof AppError)
    assert.deepEqual([up.status, up.code, up.details, up.retryable], [504, 'PROVIDER_TIMEOUT', { retryable: true }, true])
    assert.equal(new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true).message, 'An upstream service is not available right now')

    const none = new NoRouteError()
    assert.ok(none instanceof AppError)
    assert.deepEqual([none.status, none.code, none.details], [422, 'NO_ROUTE', undefined])
    assert.equal(notFound('Stop').message, 'Stop not found')
  })
})

// A tiny app with the real request logger and error handler, logging into memory.
const lines: Record<string, unknown>[] = []
const sink = new Writable({ write(chunk, _enc, done) { lines.push(JSON.parse(String(chunk))); done() } })
const app = express()
app.use(createRequestLogger(pino({ level: 'info' }, sink)))
app.get('/boom', () => {
  throw Object.assign(new Error('secret internals'), { code: '23505', detail: 'Failing row contains (12 Secret Street)' })
})
app.get('/late', (_req, res, next) => { res.write('partial'); next(new Error('after headers')) })
app.get('/upstream', () => { throw new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true, 'The route service is not available right now') })
app.use(errorHandler)

let base = ''
let server: ReturnType<typeof app.listen>
before(() => {
  server = app.listen(0)
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())

describe('errorHandler', () => {
  it('sends an AppError subclass in the usual shape', async () => {
    const res = await fetch(`${base}/upstream`)
    assert.equal(res.status, 503)
    assert.deepEqual(await res.json(), {
      error: { code: 'PROVIDER_UNAVAILABLE', message: 'The route service is not available right now', details: { retryable: true } },
    })
  })

  it('hides an unknown error from the client, and logs where it happened without its message or data', async () => {
    lines.length = 0
    const res = await fetch(`${base}/boom`)
    assert.equal(res.status, 500)
    assert.deepEqual(await res.json(), { error: { code: 'INTERNAL', message: 'Something went wrong' } })
    const logged = lines.find((l) => l.msg === 'Unhandled error') as { error: string; code: string; frames: string; reqId: string }
    assert.deepEqual([logged.error, logged.code], ['Error', '23505'])
    assert.match(logged.frames, /errors\.test/)
    assert.doesNotMatch(JSON.stringify(lines), /secret internals|Secret Street/)
    assert.equal(logged.reqId, res.headers.get('x-request-id'))
  })

  it('leaves a response that has already started to Express', async () => {
    const res = await fetch(`${base}/late`).then((r) => r.text()).catch((e: Error) => e)
    // Express ends the half-sent response itself; we never try to send a second JSON body.
    assert.ok(res instanceof Error || !String(res).includes('INTERNAL'))
  })
})

describe('request logger', () => {
  it('logs method, route, status and ms with the request id, never the query key or headers', async () => {
    lines.length = 0
    const res = await fetch(`${base}/upstream?key=SECRET`, { headers: { authorization: 'Bearer SECRET', cookie: 'a=SECRET' } })
    await res.text()
    await new Promise((r) => setTimeout(r, 20))
    const line = lines.find((l) => l.msg === 'request completed' || l.status === 503)!
    assert.equal(line.method, 'GET')
    assert.equal(line.route, '/upstream')
    assert.equal('req' in line, false) // the path is logged once, as `route`
    assert.equal(line.status, 503)
    assert.equal(typeof line.ms, 'number')
    assert.equal(line.reqId, res.headers.get('x-request-id'))
    assert.equal(JSON.stringify(lines).includes('SECRET'), false)
  })

  it('logs the full route pattern even when an error left a mounted router', async () => {
    const sub = express.Router()
    sub.get('/:id/stops/:stopId', () => { throw new UpstreamError(503, 'PROVIDER_UNAVAILABLE', true) })
    const mounted = express()
    const seen: Record<string, unknown>[] = []
    const out = new Writable({ write(c, _e, d) { seen.push(JSON.parse(String(c))); d() } })
    mounted.use(createRequestLogger(pino(out)))
    mounted.use('/api/trips', sub)
    mounted.use(errorHandler)
    const s = mounted.listen(0)
    const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}`
    await (await fetch(`${url}/api/trips/abc/stops/def?x=1`)).text()
    await (await fetch(`${url}/api/nope`)).text()
    await new Promise((r) => setTimeout(r, 20))
    s.close()
    assert.deepEqual(seen.map((l) => l.route), ['/api/trips/:id/stops/:stopId', '/api/nope'])
  })

  it('reuses a safe incoming X-Request-Id and replaces an unsafe one', async () => {
    const ok = await fetch(`${base}/upstream`, { headers: { 'x-request-id': 'abc-123' } })
    assert.equal(ok.headers.get('x-request-id'), 'abc-123')
    const bad = await fetch(`${base}/upstream`, { headers: { 'x-request-id': 'x'.repeat(65) } })
    assert.notEqual(bad.headers.get('x-request-id'), 'x'.repeat(65))
    assert.match(bad.headers.get('x-request-id')!, /^[0-9a-f-]{36}$/)
  })
})
