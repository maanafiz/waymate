import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import express from 'express'
import { UpstreamError } from '../../core/errors.js'
import { errorHandler } from '../../core/http/errorHandler.js'
import { createChatRouter } from './agent.routes.js'
import { chatReply } from './agent.schemas.js'
import type { AgentService } from './agent.service.js'

// The router alone, with a fake service: no database and no model.
let chat: AgentService['chat']
const forgotten: string[][] = []
const app = express()
app.use(express.json())
app.use((req, _res, next) => {
  req.user = { id: 'u1' }
  next()
})
app.use(
  '/api/chat',
  createChatRouter({
    agent: { chat: (...args) => chat(...args) },
    chats: { forgetConversation: async (userId, conversationId) => void forgotten.push([userId, conversationId]) },
    chatLimit: (_q, _s, next) => next(),
  }),
)
app.use(errorHandler)

let base = ''
let server: ReturnType<typeof app.listen>
before(() => {
  server = app.listen(0)
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())

const send = (extra: object = {}) =>
  fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversationId: '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10', message: 'hi', ...extra }),
  })

const mall = { placeId: 'p1', name: 'Avalon Mall', address: '48 Kenmount Rd', lat: 47.5578, lng: -52.7391 }

const timeout = () => new UpstreamError(504, 'PROVIDER_TIMEOUT', true, 'Mate took too long to answer')

describe('POST /api/chat stream', () => {
  it('sends the whole reply as one done event', async () => {
    chat = async () => ({ parts: [{ type: 'text', text: 'Which mall?' }] })
    const res = await send()
    assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/)
    assert.equal(await res.text(), 'event: done\ndata: {"parts":[{"type":"text","text":"Which mall?"}]}\n\n')
  })

  it('answers with an ordinary error when nothing was sent yet', async () => {
    chat = async () => {
      throw timeout()
    }
    const res = await send()
    assert.equal(res.status, 504)
    assert.equal(((await res.json()) as { error: { code: string } }).error.code, 'PROVIDER_TIMEOUT')
  })

  it('sends status events, and an error event once one has gone out', async () => {
    chat = async (_user, _body, opts) => {
      opts?.onStatus?.('Searching for places…')
      throw timeout()
    }
    const res = await send()
    assert.equal(res.status, 200)
    assert.equal(
      await res.text(),
      'event: status\ndata: {"text":"Searching for places…"}\n\n' +
        'event: error\ndata: {"code":"PROVIDER_TIMEOUT","message":"Mate took too long to answer"}\n\n',
    )
  })

  it('says where the person was going when it fails after a route', async () => {
    chat = async (_user, _body, opts) => {
      opts?.onStatus?.('Working out the route…')
      opts?.onRoute?.(mall)
      throw timeout()
    }
    const res = await send()
    assert.ok((await res.text()).endsWith(`event: error\ndata: ${JSON.stringify({ code: 'PROVIDER_TIMEOUT', message: 'Mate took too long to answer', destination: mall })}\n\n`))
  })

  it('passes on the location, the time and the known places', async () => {
    let got: unknown
    chat = async (_user, body) => {
      got = body
      return { parts: [{ type: 'text', text: 'ok' }] }
    }
    const extra = { location: { lat: 47.5, lng: -52.7 }, now: '2026-12-21T14:05:00-03:30', places: [mall] }
    assert.equal((await send(extra)).status, 200)
    assert.deepEqual(got, { conversationId: '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10', message: 'hi', ...extra })
  })

  it('rejects bad coordinates, a time without its offset and too many places', async () => {
    chat = async () => assert.fail('not reached')
    for (const extra of [
      { location: { lat: 91, lng: 0 } },
      { now: '2026-12-21T14:05:00' },
      { places: [{ ...mall, lng: 181 }] },
      { places: Array(11).fill(mall) },
    ]) {
      assert.equal((await send(extra)).status, 400, JSON.stringify(extra).slice(0, 60))
    }
  })

  it('passes on the place picks, and rejects a pick that is not among the places sent', async () => {
    let got: any
    chat = async (_user, body) => {
      got = body
      return { parts: [{ type: 'text', text: 'ok' }] }
    }
    const placeChoices = [{ slot: 'destination', placeId: 'p1' }]
    assert.equal((await send({ places: [mall], placeChoices })).status, 200)
    assert.deepEqual(got.placeChoices, placeChoices)
    chat = async () => assert.fail('not reached')
    for (const extra of [
      { places: [mall], placeChoices: [{ slot: 'destination', placeId: 'nope' }] },
      { placeChoices: [{ slot: 'destination', placeId: 'p1' }] },
      { places: [mall], placeChoices: [{ slot: 'somewhere', placeId: 'p1' }] },
      { places: [mall], placeChoices: Array(11).fill({ slot: 'stop', placeId: 'p1' }) },
    ]) {
      assert.equal((await send(extra)).status, 400, JSON.stringify(extra).slice(0, 80))
    }
  })

  it('sends every kind of part, with at most five places to choose from', async () => {
    const choices = (count: number) => ({
      type: 'place-choices' as const,
      questions: [{ id: 'destination', slot: 'destination' as const, question: 'Which one?', places: Array(count).fill({ ...mall, distanceM: null }) }],
      source: 'fake',
    })
    const plan = { type: 'trip-plan' as const, request: { from: { label: 'Home', lat: 47, lng: -52, gps: false }, stops: [], to: { label: 'Mall', lat: 47.5, lng: -52.7 } }, arrival: { at: '2026-12-21T14:40:00-03:30', stopMinutes: 15, lateMinutes: 4 } }
    const reply = { parts: [{ type: 'text' as const, text: 'Here' }, choices(5), plan], places: [mall] }
    chat = async () => reply
    assert.equal(await (await send()).text(), `event: done\ndata: ${JSON.stringify(reply)}\n\n`)
    assert.ok(!chatReply.safeParse({ parts: [choices(6)] }).success)
  })
})

describe('DELETE /api/chat/:conversationId (Start over)', () => {
  const CHAT = '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10'
  const remove = (id: string) => fetch(`${base}/api/chat/${id}`, { method: 'DELETE' })

  it('forgets one chat of the current user and answers 204, every time', async () => {
    forgotten.length = 0
    for (let i = 0; i < 2; i++) assert.equal((await remove(CHAT)).status, 204)
    assert.deepEqual(forgotten, [['u1', CHAT], ['u1', CHAT]])
  })

  it('refuses a conversation id that is not a uuid, and deletes nothing', async () => {
    forgotten.length = 0
    assert.equal((await remove('all')).status, 400)
    assert.deepEqual(forgotten, [])
  })
})
