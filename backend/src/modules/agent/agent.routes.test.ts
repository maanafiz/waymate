import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, describe, it } from 'node:test'
import express from 'express'
import { UpstreamError } from '../../core/errors.js'
import { errorHandler } from '../../core/http/errorHandler.js'
import { createChatRouter } from './agent.routes.js'
import type { AgentService } from './agent.service.js'

// The router alone, with a fake service: no database and no model.
let chat: AgentService['chat']
const app = express()
app.use(express.json())
app.use((req, _res, next) => {
  req.user = { id: 'u1' }
  next()
})
app.use('/api/chat', createChatRouter({ agent: { chat: (...args) => chat(...args) }, chatLimit: (_q, _s, next) => next() }))
app.use(errorHandler)

let base = ''
let server: ReturnType<typeof app.listen>
before(() => {
  server = app.listen(0)
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())

const send = () =>
  fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversationId: '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10', message: 'hi' }),
  })

const timeout = () => new UpstreamError(504, 'PROVIDER_TIMEOUT', true, 'Mate took too long to answer')

describe('POST /api/chat stream', () => {
  it('sends the pieces, then the whole reply', async () => {
    chat = async (_user, _body, opts) => {
      opts?.onText?.('Which ')
      opts?.onText?.('mall?')
      return { parts: [{ type: 'text', text: 'Which mall?' }] }
    }
    const res = await send()
    assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/)
    assert.equal(
      await res.text(),
      'event: delta\ndata: {"text":"Which "}\n\n' +
        'event: delta\ndata: {"text":"mall?"}\n\n' +
        'event: done\ndata: {"parts":[{"type":"text","text":"Which mall?"}]}\n\n',
    )
  })

  it('answers with an ordinary error when nothing was sent yet', async () => {
    chat = async () => {
      throw timeout()
    }
    const res = await send()
    assert.equal(res.status, 504)
    assert.equal(((await res.json()) as { error: { code: string } }).error.code, 'PROVIDER_TIMEOUT')
  })

  it('sends an error event when it fails halfway', async () => {
    chat = async (_user, _body, opts) => {
      opts?.onText?.('Which ')
      throw timeout()
    }
    const res = await send()
    assert.equal(res.status, 200)
    assert.match(await res.text(), /event: error\ndata: \{"code":"PROVIDER_TIMEOUT"/)
  })
})
