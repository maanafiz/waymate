import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import type { Pool } from '../core/db/pool.js'
import { createLogger } from '../core/logger.js'
import { createApp } from '../createApp.js'
import type { PlaceProvider } from '../providers/placeProvider.js'
import type { RouteProvider } from '../providers/routeProvider.js'
import { buildOpenApiDocument } from './openapi.js'

// Every operation the API has. If a route is added in code, add it here and in openapi.ts.
const OPERATIONS = [
  'get /api/health',
  'post /api/chat',
  'post /api/places/search',
  'post /api/routes/preview',
  'post /api/trips',
  'post /api/trips/{id}/start',
  'get /api/trips',
  'get /api/trips/{id}',
  'put /api/trips/{id}',
  'patch /api/trips/{id}',
  'post /api/trips/{id}/stops/{stopId}/arrive',
  'delete /api/trips/{id}',
  'post /api/trips/{id}/restore',
  'delete /api/chat/{conversationId}',
  'delete /api/me/data',
]

describe('OpenAPI document', () => {
  const doc = buildOpenApiDocument()

  it('documents every operation, and nothing else', () => {
    const found = Object.entries(doc.paths ?? {}).flatMap(([path, item]) =>
      ['get', 'post', 'put', 'patch', 'delete'].filter((m) => (item as Record<string, unknown>)[m]).map((m) => `${m} ${path}`),
    )
    assert.deepEqual(found.sort(), [...OPERATIONS].sort())
  })

  it('gives every operation a summary and at least one response', () => {
    for (const [path, item] of Object.entries(doc.paths ?? {})) {
      for (const [method, op] of Object.entries(item as Record<string, { summary?: string; responses?: object }>)) {
        assert.ok(op.summary, `${method} ${path} has no summary`)
        assert.ok(Object.keys(op.responses ?? {}).length > 0, `${method} ${path} has no responses`)
      }
    }
  })

  it('describes the chat request, its events and every reply part', () => {
    const post = (doc.paths?.['/api/chat'] as { post: { description: string; requestBody: unknown; responses: Record<string, unknown> } }).post
    const request = JSON.stringify(post.requestBody)
    for (const field of ['conversationId', 'message', 'location', 'now', 'places']) assert.ok(request.includes(`"${field}"`), field)
    const response = JSON.stringify(post.responses['200'])
    for (const part of ['text', 'place-choices', 'trip-plan']) assert.ok(response.includes(`"${part}"`), part)
    for (const event of ['status', 'delta', 'done', 'error']) assert.ok(post.description.includes(`\`${event}\``), event)
    assert.ok(response.includes('"places"') && post.description.includes('`places` (up to 10)'), 'places to send back')
    for (const field of ['arrival', 'stopMinutes', 'spareMinutes', 'lateMinutes']) assert.ok(response.includes(`"${field}"`), field)
    assert.ok(post.description.includes('`{ code, message, destination? }`'), 'destination on the error event')
  })

  it('takes request bodies from the real zod schemas', () => {
    const post = (doc.paths?.['/api/trips'] as { post: { requestBody: { content: Record<string, { schema: { properties: object } }> } } }).post
    const props = post.requestBody.content['application/json'].schema.properties
    assert.ok('clientRequestId' in props && 'from' in props && 'to' in props)
  })
})

describe('GET /api/docs', () => {
  // The pool throws if it is touched: the docs must be reachable without the auth stub.
  const pool = { query: async () => assert.fail('docs must not need the user lookup') } as unknown as Pool
  const unused = { computeRoute: async () => assert.fail('unused') } as RouteProvider
  const places = { source: 'fake', searchPlaces: async () => assert.fail('unused'), searchAlongRoute: async () => assert.fail('unused'), addressAt: async () => null } as PlaceProvider
  const app = createApp({ config: { FRONTEND_ORIGIN: 'http://localhost' }, pool, logger: createLogger({ level: 'silent' }), routeProvider: unused, placeProvider: places, llmProvider: null })
  let base = ''
  let server: ReturnType<typeof app.listen>
  before(() => {
    server = app.listen(0)
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  after(() => server.close())

  it('serves the spec as JSON', async () => {
    const res = await fetch(`${base}/api/docs/openapi.json`)
    assert.equal(res.status, 200)
    const body = (await res.json()) as { openapi: string; info: { title: string } }
    assert.equal(body.openapi, '3.1.0')
    assert.equal(body.info.title, 'Waymate API')
  })

  it('serves the Scalar API reference page', async () => {
    const res = await fetch(`${base}/api/docs/`)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type') ?? '', /text\/html/)
    const html = await res.text()
    assert.match(html, /scalar/i)
    assert.match(html, /\/api\/docs\/openapi\.json/)
  })
})

describe('the app as deployed', () => {
  // Built as app.ts builds it, with no allowDeleteAll. Only the demo user lookup may reach the database.
  const pool = { query: async () => ({ rows: [{ id: 'u1' }] }) } as unknown as Pool
  const app = createApp({ config: { FRONTEND_ORIGIN: 'http://localhost' }, pool, logger: createLogger({ level: 'silent' }), routeProvider: {} as RouteProvider, placeProvider: { source: 'fake' } as PlaceProvider, llmProvider: null })

  it('has "delete all my data" switched off', async () => {
    const server = app.listen(0)
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/me/data`, { method: 'DELETE' })
    server.close()
    assert.equal(res.status, 403)
  })
})
