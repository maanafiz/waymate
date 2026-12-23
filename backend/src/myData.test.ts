import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, describe, it } from 'node:test'
import express from 'express'
import type { Database } from './core/db/kysely.js'
import { errorHandler } from './core/http/errorHandler.js'
import { createForgetUser, createMyDataRouter } from './myData.js'

// The router with a fake delete, and the unit of work with a fake transaction: no database. The deletes themselves are in myData.db.test.ts.
const calls: string[] = []
const counts = { trips: 2, drafts: 1, chatMessages: 6, runs: 3 }
const forgetUser = async (userId: string) => (calls.push(userId), counts)

const app = express()
app.use((req, _res, next) => {
  req.user = { id: 'u1' }
  next()
})
app.use('/api/me', createMyDataRouter({ forgetUser, allowDeleteAll: true }))
app.use('/public/me', createMyDataRouter({ forgetUser, allowDeleteAll: false }))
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

describe('DELETE /api/me/data', () => {
  it('forgets everything of the current user and says how much', async () => {
    const res = await remove('/api/me/data')
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { deleted: counts })
    assert.deepEqual(calls, ['u1'])
  })

  it('refuses when switched off, and deletes nothing', async () => {
    const res = await remove('/public/me/data')
    assert.equal(res.status, 403)
    assert.equal(((await res.json()) as { error: { code: string } }).error.code, 'DELETE_ALL_DISABLED')
    assert.deepEqual(calls, [])
  })
})

describe('createForgetUser', () => {
  // A stand-in database whose transaction hands the same token to every part.
  const fakeDb = { transaction: () => ({ execute: <T>(fn: (tx: unknown) => Promise<T>) => fn('tx') }) } as unknown as Database

  it('runs each module delete on the same transaction and adds up the counts', async () => {
    const seen: unknown[] = []
    const forget = createForgetUser(fakeDb, {
      trips: async (tx, userId) => (seen.push([tx, userId]), { trips: 2, drafts: 1 }),
      chats: async (tx, userId) => (seen.push([tx, userId]), { chatMessages: 6, runs: 3 }),
    })
    assert.deepEqual(await forget('u1'), counts)
    assert.deepEqual(seen, [['tx', 'u1'], ['tx', 'u1']])
  })

  it('fails as a whole when one module delete fails', async () => {
    const forget = createForgetUser(fakeDb, {
      trips: async () => ({ trips: 1, drafts: 0 }),
      chats: async () => {
        throw new Error('chat delete failed')
      },
    })
    await assert.rejects(forget('u1'), /chat delete failed/)
  })
})
