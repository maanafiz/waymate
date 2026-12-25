import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, it } from 'node:test'
import express from 'express'
import { UpstreamError } from '../../core/errors.js'
import { errorHandler } from '../../core/http/errorHandler.js'
import { CONVERSATION, HOME, NOW, place } from './agent.fake.js'
import { createChatRouter } from './agent.routes.js'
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
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/chat`
})
after(() => server.close())

const send = (extra: object = {}) =>
  fetch(base, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversationId: CONVERSATION, message: 'hi', now: NOW, ...extra }),
  })
const { distanceM: _distance, wheelchairParking: _parking, ...mall } = place('g1', 'Avalon Mall')

it('streams what Mate is doing, then the whole reply', async () => {
  const reply = { parts: [{ type: 'text' as const, text: 'Which mall?' }], places: [mall] }
  chat = async (_user, _request, options) => {
    options?.onStatus?.('Searching for places…')
    return reply
  }
  const res = await send()
  assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/)
  assert.equal(await res.text(), `event: status\ndata: {"text":"Searching for places…"}\n\nevent: done\ndata: ${JSON.stringify(reply)}\n\n`)
})

it('answers a failure with an error status, or with an error event once the stream has begun', async () => {
  let begun = false
  chat = async (_user, _request, options) => {
    if (begun) options?.onStatus?.('Working out the trip…')
    options?.onFailure?.(mall)
    throw new UpstreamError(504, 'PROVIDER_TIMEOUT', true, 'Mate took too long to answer')
  }
  assert.equal((await send()).status, 504)
  begun = true
  const error = { code: 'PROVIDER_TIMEOUT', message: 'Mate took too long to answer', destination: mall }
  assert.ok((await (await send()).text()).endsWith(`event: error\ndata: ${JSON.stringify(error)}\n\n`))
})

it('refuses a request it cannot trust', async () => {
  chat = async () => assert.fail('not reached')
  for (const extra of [
    { location: { ...HOME, lat: 91 } },
    { now: '2026-12-24T14:05:00' },
    { places: Array(11).fill(mall) },
    { placeChoices: [{ slot: 'somewhere', place: mall }] },
  ]) {
    assert.equal((await send(extra)).status, 400, JSON.stringify(extra).slice(0, 60))
  }
})

it('starts over: forgets one chat of this person, every time it is asked', async () => {
  const forget = (id: string) => fetch(`${base}/${id}`, { method: 'DELETE' })
  assert.deepEqual([(await forget(CONVERSATION)).status, (await forget(CONVERSATION)).status, (await forget('all')).status], [204, 204, 400])
  assert.deepEqual(forgotten, Array(2).fill(['u1', CONVERSATION]))
})
