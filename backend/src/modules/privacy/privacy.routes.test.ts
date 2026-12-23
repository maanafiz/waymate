import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, describe, it } from 'node:test'
import express from 'express'
import { errorHandler } from '../../core/http/errorHandler.js'
import type { PrivacyRepository } from './privacy.repository.js'
import { createPrivacyRouter } from './privacy.routes.js'

// The router alone, with a fake repository: no database. The deletes themselves are in privacy.repository.db.test.ts.
const calls: string[][] = []
const counts = { trips: 2, drafts: 1, chatMessages: 6, runs: 3 }
const privacy: PrivacyRepository = {
  forgetConversation: async (userId, conversationId) => void calls.push(['chat', userId, conversationId]),
  forgetUser: async (userId) => (calls.push(['all', userId]), counts),
}

const app = express()
app.use((req, _res, next) => {
  req.user = { id: 'u1' }
  next()
})
app.use('/api', createPrivacyRouter({ privacy, allowDeleteAll: true }))
app.use('/public', createPrivacyRouter({ privacy, allowDeleteAll: false }))
app.use(errorHandler)

let base = ''
let server: ReturnType<typeof app.listen>
before(() => {
  server = app.listen(0)
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())
beforeEach(() => (calls.length = 0))

const remove = (path: string) => fetch(`${base}${path}`, { method: 'DELETE' })
const CHAT = '5e0c7a52-9d1b-4d0e-8f43-7b2a1c9e6f10'

describe('deletion endpoints', () => {
  it('forgets one chat of the current user and answers 204, every time', async () => {
    for (let i = 0; i < 2; i++) assert.equal((await remove(`/api/chat/${CHAT}`)).status, 204)
    assert.deepEqual(calls, [['chat', 'u1', CHAT], ['chat', 'u1', CHAT]])
  })

  it('refuses a conversation id that is not a uuid, and deletes nothing', async () => {
    assert.equal((await remove('/api/chat/all')).status, 400)
    assert.deepEqual(calls, [])
  })

  it('forgets everything of the current user and says how much', async () => {
    const res = await remove('/api/me/data')
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { deleted: counts })
    assert.deepEqual(calls, [['all', 'u1']])
  })

  it('refuses to delete everything when switched off, but still clears a chat', async () => {
    const res = await remove('/public/me/data')
    assert.equal(res.status, 403)
    assert.equal(((await res.json()) as { error: { code: string } }).error.code, 'DELETE_ALL_DISABLED')
    assert.equal((await remove(`/public/chat/${CHAT}`)).status, 204)
    assert.deepEqual(calls, [['chat', 'u1', CHAT]])
  })
})
