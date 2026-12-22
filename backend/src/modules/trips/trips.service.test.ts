import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AppError } from '../../core/errors.js'
import { createFakeTripsRepository, fakeRouteProvider } from './trips.repository.fake.js'
import type { TripsRepository } from './trips.repository.js'
import type { CreateTripBody } from './trips.schemas.js'
import { createTripsService } from './trips.service.js'

const USER = 'user-1'
const home = { label: 'Home', lat: 47.56, lng: -52.71, gps: false }
const fuel = { label: 'Irving', lat: 47.55, lng: -52.73 }
const cafe = { label: 'Cafe', lat: 47.57, lng: -52.74 }
const mall = { label: 'Avalon Mall', lat: 47.56, lng: -52.75 }
const KEY = '11111111-1111-4111-8111-111111111111'

const body = (over: Partial<CreateTripBody> = {}): CreateTripBody => ({
  clientRequestId: KEY,
  from: home,
  stops: [fuel],
  to: mall,
  date: '2026-12-10',
  departedAt: '10:00',
  ...over,
})

function setup(wrap: (repo: TripsRepository) => TripsRepository = (r) => r, now?: () => Date) {
  const { repo } = createFakeTripsRepository()
  return createTripsService({ repo: wrap(repo), routeProvider: fakeRouteProvider, now })
}

/** Asserts the promise rejects with an AppError of this status and code. */
async function rejectsWith(p: Promise<unknown>, status: number, code: string) {
  await assert.rejects(p, (e: unknown) => e instanceof AppError && e.status === status && e.code === code)
}

describe('createTrip: idempotent on clientRequestId', () => {
  it('a retry returns the same trip with created:false', async () => {
    const trips = setup()
    const first = await trips.createTrip(USER, body())
    const retry = await trips.createTrip(USER, body())
    assert.equal(first.created, true)
    assert.equal(retry.created, false)
    assert.deepEqual(retry.trip, first.trip)
  })

  it('the same key with a different trip is a 409', async () => {
    const trips = setup()
    await trips.createTrip(USER, body())
    await rejectsWith(trips.createTrip(USER, body({ to: cafe })), 409, 'IDEMPOTENCY_KEY_REUSED')
  })

  it('a parallel request that loses the insert race replays the winner', async () => {
    let racing = false
    const trips = setup((repo) => ({
      ...repo,
      // The loser checked before the winner saved, then its insert hits the unique key.
      findIdByClientRequest: async (u, k) => (racing ? ((racing = false), undefined) : repo.findIdByClientRequest(u, k)),
    }))
    const winner = await trips.createTrip(USER, body())
    racing = true
    const loser = await trips.createTrip(USER, body())
    assert.equal(loser.created, false)
    assert.equal(loser.trip.id, winner.trip.id)
  })
})

describe('createTrip: default date and time', () => {
  it('uses UTC for both when the client sends neither', async () => {
    // 21:00 on Dec 20 in St. John's is 00:30 UTC on Dec 21: both values must come from the same zone.
    const trips = setup(undefined, () => new Date('2026-12-21T00:30:00Z'))
    const { trip } = await trips.createTrip(USER, body({ date: undefined, departedAt: undefined }))
    assert.equal(trip.date, '2026-12-21')
    assert.equal(trip.departedAt, '00:30')
  })

  it("keeps the client's local date and time when sent", async () => {
    const trips = setup(undefined, () => new Date('2026-12-21T00:30:00Z'))
    const { trip } = await trips.createTrip(USER, body({ date: '2026-12-20', departedAt: '21:00' }))
    assert.equal(trip.date, '2026-12-20')
    assert.equal(trip.departedAt, '21:00')
  })
})

describe('replaceTrip', () => {
  it('keeps an arrival only for the same place in the same position', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body({ stops: [fuel, cafe] }))
    await trips.markArrived(USER, trip.id, trip.legs[0].id)
    await trips.markArrived(USER, trip.id, trip.legs[1].id)

    // Position 0 is still Irving; position 1 changes from Cafe to the mall.
    const replaced = await trips.replaceTrip(USER, trip.id, { from: home, stops: [fuel, mall], to: cafe })
    assert.notEqual(replaced.legs[0].arrivedAt, null)
    assert.equal(replaced.legs[1].arrivedAt, null)
    assert.equal(replaced.legs[2].arrivedAt, null)
  })

  it('drops an arrival when the place at that position changes', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body())
    await trips.markArrived(USER, trip.id, trip.legs[0].id)
    const replaced = await trips.replaceTrip(USER, trip.id, { from: home, stops: [cafe], to: mall })
    assert.equal(replaced.legs[0].arrivedAt, null)
  })

  it('a name that was the old destination follows the new one', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body())
    assert.equal(trip.name, 'Avalon Mall')
    const replaced = await trips.replaceTrip(USER, trip.id, { from: home, stops: [], to: cafe })
    assert.equal(replaced.name, 'Cafe')
  })

  it('a custom name is kept', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body({ name: 'Saturday errands' }))
    const replaced = await trips.replaceTrip(USER, trip.id, { from: home, stops: [], to: cafe })
    assert.equal(replaced.name, 'Saturday errands')
  })

  it('a finished trip cannot be replaced (409)', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body())
    await trips.patchTrip(USER, trip.id, { status: 'completed' })
    await rejectsWith(trips.replaceTrip(USER, trip.id, { from: home, stops: [], to: cafe }), 409, 'TRIP_NOT_EDITABLE')
  })

  it('a missing or deleted trip is a 404', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body())
    await trips.softDeleteTrip(USER, trip.id)
    await rejectsWith(trips.replaceTrip(USER, trip.id, { from: home, stops: [], to: cafe }), 404, 'NOT_FOUND')
  })
})

describe('patchTrip', () => {
  it('finishing stamps endedAt; the status cannot change afterwards (409)', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body())
    const done = await trips.patchTrip(USER, trip.id, { status: 'completed' })
    assert.equal(done.status, 'completed')
    assert.notEqual(done.endedAt, null)
    await rejectsWith(trips.patchTrip(USER, trip.id, { status: 'in_progress' }), 409, 'TRIP_FINISHED')
    await rejectsWith(trips.patchTrip(USER, trip.id, { status: 'cancelled' }), 409, 'TRIP_FINISHED')
  })

  it('a finished trip can still be renamed', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body())
    await trips.patchTrip(USER, trip.id, { status: 'completed' })
    assert.equal((await trips.patchTrip(USER, trip.id, { name: 'Done' })).name, 'Done')
  })
})

describe('markArrived', () => {
  it('is idempotent: a second call keeps the first arrival time', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body())
    const first = await trips.markArrived(USER, trip.id, trip.legs[0].id)
    const second = await trips.markArrived(USER, trip.id, trip.legs[0].id)
    assert.notEqual(first.legs[0].arrivedAt, null)
    assert.equal(second.legs[0].arrivedAt, first.legs[0].arrivedAt)
  })

  it('an unknown stop is a 404', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body())
    await rejectsWith(trips.markArrived(USER, trip.id, 'nope'), 404, 'NOT_FOUND')
  })
})

describe('a trip deleted while a request is running', () => {
  it('answers 404, never a crash', async () => {
    let deleteNow: () => Promise<unknown> = async () => {}
    const trips = setup((repo) => ({
      ...repo,
      markStopArrived: async (tx, stopId) => {
        await repo.markStopArrived(tx, stopId)
        await deleteNow() // another request deletes the trip before we read it back
      },
    }))
    const { trip } = await trips.createTrip(USER, body())
    deleteNow = () => trips.softDeleteTrip(USER, trip.id)
    await rejectsWith(trips.markArrived(USER, trip.id, trip.legs[0].id), 404, 'NOT_FOUND')
  })

  it("another user's trip is a 404", async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body())
    await rejectsWith(trips.getTripDetail('someone-else', trip.id), 404, 'NOT_FOUND')
  })
})

describe('listTrips: keyset paging', () => {
  it('pages newest first and the cursor continues where the page ended', async () => {
    const trips = setup()
    const days = ['2026-12-01', '2026-12-02', '2026-12-03']
    for (const [i, date] of days.entries()) {
      await trips.createTrip(USER, body({ clientRequestId: `${KEY.slice(0, -1)}${i}`, date }))
    }
    const page1 = await trips.listTrips(USER, 2)
    assert.deepEqual(page1.trips.map((t) => t.date), ['2026-12-03', '2026-12-02'])
    assert.equal(page1.total, 3)
    assert.ok(page1.nextCursor)
    const page2 = await trips.listTrips(USER, 2, page1.nextCursor!)
    assert.deepEqual(page2.trips.map((t) => t.date), ['2026-12-01'])
    assert.equal(page2.nextCursor, null)
  })

  it('include=legs adds origin, legs and a thumbnail', async () => {
    const trips = setup()
    await trips.createTrip(USER, body())
    const [item] = (await trips.listTrips(USER, 10, undefined, true)).trips
    assert.equal(item.legs?.length, 2)
    assert.equal(item.origin?.label, 'Home')
    assert.equal(item.thumb?.length, 3)
  })

  it('rejects a malformed cursor with 400 before it reaches the database', async () => {
    let listed = false
    const trips = setup((repo) => ({ ...repo, listTrips: async (...a) => ((listed = true), repo.listTrips(...a)) }))
    const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
    for (const bad of ['abc', enc(['x', 'y', 'z']), enc(['2026-12-10']), enc({ a: 1 }), enc(['2026-12-10', '25:00', KEY])]) {
      await rejectsWith(trips.listTrips(USER, 2, bad), 400, 'BAD_CURSOR')
    }
    assert.equal(listed, false)
  })
})

describe('planned stop minutes', () => {
  it('are saved per stop and come back on each leg; the destination has none', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body({ stops: [{ ...fuel, minutes: 20 }, cafe] }))
    assert.deepEqual(
      trip.legs.map((l) => l.plannedMinutes),
      [20, null, null],
    )
  })

  it('a retry with the same minutes replays; other minutes with the same key is a 409', async () => {
    const trips = setup()
    const first = await trips.createTrip(USER, body({ stops: [{ ...fuel, minutes: 20 }] }))
    const retry = await trips.createTrip(USER, body({ stops: [{ ...fuel, minutes: 20 }] }))
    assert.equal(retry.created, false)
    assert.deepEqual(retry.trip, first.trip)
    await rejectsWith(trips.createTrip(USER, body({ stops: [{ ...fuel, minutes: 25 }] })), 409, 'IDEMPOTENCY_KEY_REUSED')
    await rejectsWith(trips.createTrip(USER, body({ stops: [fuel] })), 409, 'IDEMPOTENCY_KEY_REUSED')
  })

  it('replace saves the new minutes', async () => {
    const trips = setup()
    const { trip } = await trips.createTrip(USER, body({ stops: [{ ...fuel, minutes: 20 }] }))
    const replaced = await trips.replaceTrip(USER, trip.id, { from: home, stops: [{ ...fuel, minutes: 45 }], to: mall })
    assert.deepEqual(
      replaced.legs.map((l) => l.plannedMinutes),
      [45, null],
    )
  })

  it('include=legs lists them too', async () => {
    const trips = setup()
    await trips.createTrip(USER, body({ stops: [{ ...fuel, minutes: 15 }] }))
    const list = await trips.listTrips(USER, 20, undefined, true)
    assert.deepEqual(
      list.trips[0].legs?.map((l) => l.plannedMinutes),
      [15, null],
    )
  })
})

describe('startDraft: the trip Mate planned becomes the started trip', () => {
  const draft = { start: 'here' as const, stops: [], destination: { placeId: 'g1', name: 'Avalon Mall', address: '48 Kenmount Rd', lat: 47.56, lng: -52.75 } }

  async function withDraft() {
    const { repo, draftStore } = createFakeTripsRepository()
    const trips = createTripsService({ repo, routeProvider: fakeRouteProvider })
    const id = await draftStore.save(USER, 'conv-1', draft)
    return { trips, draftStore, id }
  }

  it('is invisible until started, then is the trip, with the draft gone', async () => {
    const { trips, draftStore, id } = await withDraft()
    await rejectsWith(trips.getTripDetail(USER, id), 404, 'NOT_FOUND')
    assert.equal((await trips.listTrips(USER, 20)).total, 0)

    const { trip, created } = await trips.startDraft(USER, id, body())
    assert.equal(created, true)
    assert.equal(trip.id, id)
    assert.equal(trip.status, 'in_progress')
    assert.deepEqual(await trips.getTripDetail(USER, id), trip)
    assert.equal((await trips.listTrips(USER, 20)).total, 1)
    assert.equal(await draftStore.get(USER, 'conv-1'), null)
  })

  it('a retry with the same clientRequestId returns the same trip', async () => {
    const { trips, id } = await withDraft()
    const first = await trips.startDraft(USER, id, body())
    const retry = await trips.startDraft(USER, id, body())
    assert.equal(retry.created, false)
    assert.deepEqual(retry.trip, first.trip)
  })

  it('is a 404 for a draft that is not there or not the user’s', async () => {
    const { trips, id } = await withDraft()
    await rejectsWith(trips.startDraft('someone-else', id, body()), 404, 'NOT_FOUND')
    await rejectsWith(trips.startDraft(USER, '00000000-0000-4000-8000-000000000999', body({ clientRequestId: '22222222-2222-4222-8222-222222222222' })), 404, 'NOT_FOUND')
  })
})
