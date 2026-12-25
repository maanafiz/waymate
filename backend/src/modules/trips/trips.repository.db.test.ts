// The live_trips view against a real, migrated Postgres: a draft is never read or changed as a trip.
// Runs only with TEST_DATABASE_URL set (an empty database migrated with npm run migrate); skipped otherwise.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { createDatabase, type Database } from '../../core/db/kysely.js'
import { createPool, type Pool } from '../../core/db/pool.js'
import type { ComputedRoute } from '../../providers/routeProvider.js'
import { createTripDraftStore, createTripsRepository } from './trips.repository.js'

const url = process.env.TEST_DATABASE_URL

describe('trips repository on Postgres', { skip: !url && 'TEST_DATABASE_URL is not set' }, () => {
  let pool: Pool
  let db: Database
  let userId: string
  const route: ComputedRoute = {
    origin: { label: 'Home', lat: 47.56, lng: -52.71 },
    stops: [{ label: 'Avalon Mall', lat: 47.56, lng: -52.75, legKm: 3, legMinutes: 6, steps: [] }],
    path: [
      { lat: 47.56, lng: -52.71 },
      { lat: 47.56, lng: -52.75 },
    ],
    totalKm: 3,
    totalMinutes: 6,
    source: 'fake',
  }
  const trip = (clientRequestId: string) => ({
    userId,
    clientRequestId,
    name: 'Avalon Mall',
    date: '2026-12-22',
    departedAt: '10:00',
    arriveBy: null,
    route,
    gps: false,
  })
  const draft = { stops: [] }

  before(async () => {
    pool = createPool({ DATABASE_URL: url! })
    db = createDatabase(pool)
    const user = await db
      .insertInto('users')
      .values({ name: 'Test', email: `test-${crypto.randomUUID()}@example.com` })
      .returning('id')
      .executeTakeFirstOrThrow()
    userId = user.id
  })
  after(async () => {
    await db.deleteFrom('users').where('id', '=', userId).execute()
    await pool.end()
  })

  it('keeps one draft per conversation, replaced on save', async () => {
    const drafts = createTripDraftStore(db)
    const conversation = crypto.randomUUID()
    assert.equal(await drafts.get(userId, conversation), null)
    const id = await drafts.save(userId, conversation, draft)
    const again = await drafts.save(userId, conversation, { ...draft, arriveBy: '2026-12-24T20:00:00.000Z' })
    assert.equal(again, id)
    assert.deepEqual(await drafts.get(userId, conversation), { id, draft: { ...draft, arriveBy: '2026-12-24T20:00:00.000Z' } })
    assert.notEqual(await drafts.save(userId, crypto.randomUUID(), draft), id)
  })

  it('never reads or changes a draft as a trip, through any query', async () => {
    const repo = createTripsRepository(db)
    const draftId = await createTripDraftStore(db).save(userId, crypto.randomUUID(), draft)
    const liveId = await repo.transaction(async (tx) => {
      const id = (await repo.insertTrip(tx, trip(crypto.randomUUID())))!
      await repo.insertStops(tx, id, route)
      return id
    })

    assert.equal(await repo.findTrip(userId, draftId, { includeDeleted: true }), undefined)
    assert.deepEqual(await repo.findStops(userId, draftId), [])
    assert.equal(await repo.findStatus(userId, draftId), undefined)
    const listed = await repo.listTrips(userId, { after: null, take: 50, withPath: false })
    assert.ok(listed.every((t) => t.id !== draftId) && listed.some((t) => t.id === liveId))
    assert.equal(await repo.countActive(userId), listed.length)
    assert.deepEqual(await repo.findLegs(userId, [draftId]), [])
    assert.equal(await repo.transaction((tx) => repo.lockTrip(tx, userId, draftId)), undefined)
    assert.equal(await repo.softDelete(userId, draftId), false)
    assert.equal(await repo.restore(userId, draftId), false)
    await repo.transaction((tx) => repo.patchTrip(tx, { id: draftId, userId, name: 'Hijacked', finishing: true }))
    await repo.transaction((tx) => repo.updateRoute(tx, { id: draftId, userId, name: 'Hijacked', arriveBy: null, route, gps: false }))
    const row = await db.selectFrom('trips').select(['status', 'name', 'endedAt']).where('id', '=', draftId).executeTakeFirstOrThrow()
    assert.deepEqual(row, { status: 'draft', name: null, endedAt: null })
    // A live trip is still locked through the view.
    assert.equal((await repo.transaction((tx) => repo.lockTrip(tx, userId, liveId)))?.id, liveId)
  })

  it('promotes a draft once, and then it is an ordinary trip', async () => {
    const repo = createTripsRepository(db)
    const drafts = createTripDraftStore(db)
    const conversation = crypto.randomUUID()
    const draftId = await drafts.save(userId, conversation, draft)
    const key = crypto.randomUUID()
    assert.equal(await repo.transaction((tx) => repo.promoteDraft(tx, draftId, { ...trip(key), userId: crypto.randomUUID() })), null)
    const promoted = await repo.transaction(async (tx) => {
      const id = await repo.promoteDraft(tx, draftId, trip(key))
      if (id) await repo.insertStops(tx, id, route)
      return id
    })
    assert.equal(promoted, draftId)
    assert.equal(await repo.transaction((tx) => repo.promoteDraft(tx, draftId, trip(crypto.randomUUID()))), null)
    assert.equal((await repo.findTrip(userId, draftId))?.status, 'in_progress')
    assert.equal(await repo.findIdByClientRequest(userId, key), draftId)
    assert.equal(await drafts.get(userId, conversation), null)
    // A second draft that would take an existing clientRequestId is refused, not thrown.
    const other = await drafts.save(userId, conversation, draft)
    assert.equal(await repo.transaction((tx) => repo.promoteDraft(tx, other, trip(key))), null)
  })

  it('refuses a draft without its content, and a started trip without its route', async () => {
    await assert.rejects(db.insertInto('trips').values({ userId, status: 'draft' }).execute(), /trips_draft_content/)
    await assert.rejects(db.insertInto('trips').values({ userId, status: 'in_progress' }).execute(), /trips_live_complete/)
  })
})
