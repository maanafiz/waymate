// The permanent deletes against a real Postgres: Start over (agent) and Delete my data (each module's delete in one transaction).
// Runs only with TEST_DATABASE_URL set (an empty database migrated with npm run migrate); skipped otherwise.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createDatabase, type Database } from './core/db/kysely.js'
import { createPool, type Pool } from './core/db/pool.js'
import { createChatData } from './modules/agent/chatData.js'
import { createTripDraftStore, forgetUserTrips } from './modules/trips/trips.repository.js'
import { createForgetUser } from './myData.js'

const url = process.env.TEST_DATABASE_URL

describe('deleting a person\'s data on Postgres', { skip: !url && 'TEST_DATABASE_URL is not set' }, () => {
  let pool: Pool
  let db: Database
  const users: string[] = []

  const newUser = async () => {
    const { id } = await db
      .insertInto('users')
      .values({ name: 'Test', email: `test-${crypto.randomUUID()}@example.com` })
      .returning('id')
      .executeTakeFirstOrThrow()
    users.push(id)
    return id
  }

  /** A chat with a message, a draft and a run record. */
  async function addChat(userId: string) {
    const conversationId = crypto.randomUUID()
    await db.insertInto('chatMessages').values({ userId, conversationId, role: 'user', content: 'take me home' }).execute()
    await db.insertInto('trips').values({ userId, conversationId, status: 'draft', draft: JSON.stringify({ stops: [] }) }).execute()
    await db
      .insertInto('agentRuns')
      .values({ userId, conversationId, promptVersion: 'test', model: 'fake', rounds: 1, toolCalls: '[]', inputTokens: 1, outputTokens: 1, latencyMs: 1, outcome: 'answered', errorCode: null })
      .execute()
    return conversationId
  }

  /** A started trip with its destination; soft-deleted when asked. */
  async function addTrip(userId: string, deletedAt: Date | null = null) {
    const { id } = await db
      .insertInto('trips')
      .values({ userId, clientRequestId: crypto.randomUUID(), name: 'Mall', tripDate: '2026-12-22', departedAt: '10:00', totalKm: 3, totalMinutes: 6, pathEncoded: '', routeSource: 'fake', deletedAt })
      .returning('id')
      .executeTakeFirstOrThrow()
    await db.insertInto('tripStops').values({ tripId: id, position: 0, kind: 'destination', label: 'Mall', lat: 47.5, lng: -52.7, legKm: 3, legMinutes: 6, steps: '[]' }).execute()
    return id
  }

  const count = async (table: 'trips' | 'chatMessages' | 'agentRuns', userId: string) => {
    const { n } = await db.selectFrom(table).select((eb) => eb.fn.countAll().as('n')).where('userId', '=', userId).executeTakeFirstOrThrow()
    return Number(n)
  }
  const rows = async (userId: string) => [await count('trips', userId), await count('chatMessages', userId), await count('agentRuns', userId)]

  before(() => {
    pool = createPool({ DATABASE_URL: url! })
    db = createDatabase(pool)
  })
  beforeEach(() => (users.length = 0))
  after(async () => {
    await pool.end()
  })
  const cleanUp = () => db.deleteFrom('users').where('id', 'in', users).execute()
  const chats = () => createChatData({ db, draftsOn: createTripDraftStore })

  it('Start over removes that chat only, and keeps started trips', async () => {
    const [me, other] = [await newUser(), await newUser()]
    const chat = await addChat(me)
    await addChat(me)
    await addChat(other)
    await addTrip(me)

    // Someone else's conversation id deletes nothing of theirs.
    await chats().forgetConversation(other, chat)
    assert.deepEqual(await rows(me), [3, 2, 2])

    await chats().forgetConversation(me, chat)
    assert.deepEqual(await rows(me), [2, 1, 1])
    assert.deepEqual(await rows(other), [1, 1, 1])
    await cleanUp()
  })

  it('Delete my data removes everything of that person, soft-deleted trips and stops too, and keeps the account', async () => {
    const [me, other] = [await newUser(), await newUser()]
    await addChat(me)
    await addChat(other)
    const tripIds = [await addTrip(me), await addTrip(me, new Date())]
    await addTrip(other)
    const forgetUser = createForgetUser(db, { trips: forgetUserTrips, chats: chats().forgetUser })

    assert.deepEqual(await forgetUser(me), { trips: 2, drafts: 1, chatMessages: 1, runs: 1 })
    assert.deepEqual(await rows(me), [0, 0, 0])
    assert.deepEqual(await rows(other), [2, 1, 1])
    const stops = await db.selectFrom('tripStops').select('id').where('tripId', 'in', tripIds).execute()
    assert.equal(stops.length, 0)
    assert.ok(await db.selectFrom('users').select('id').where('id', '=', me).executeTakeFirst())
    assert.deepEqual(await forgetUser(me), { trips: 0, drafts: 0, chatMessages: 0, runs: 0 })
    await cleanUp()
  })

  it('Delete my data keeps everything when the second module fails: the trips delete is rolled back', async () => {
    const me = await newUser()
    await addChat(me)
    await addTrip(me)
    const forgetUser = createForgetUser(db, {
      trips: forgetUserTrips,
      chats: async () => {
        throw new Error('chat delete failed')
      },
    })

    await assert.rejects(forgetUser(me), /chat delete failed/)
    assert.deepEqual(await rows(me), [2, 1, 1])
    await cleanUp()
  })
})
