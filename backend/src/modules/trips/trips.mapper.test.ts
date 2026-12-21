import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AppError } from '../../core/errors.js'
import { decodeCursor, encodeCursor, thumbnail } from './trips.mapper.js'

describe('list cursor', () => {
  it('round-trips the keyset', () => {
    const key = { date: '2026-12-10', departedAt: '09:30', id: '11111111-1111-4111-8111-111111111111' }
    assert.deepEqual(decodeCursor(encodeCursor(key)), [key.date, key.departedAt, key.id])
  })

  it('rejects anything we did not make', () => {
    const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
    for (const bad of ['', '!!!', enc('text'), enc([1, 2, 3]), enc(['2026-02-30', '10:00', 'not-a-uuid'])]) {
      assert.throws(() => decodeCursor(bad), (e: unknown) => e instanceof AppError && e.code === 'BAD_CURSOR')
    }
  })
})

describe('thumbnail', () => {
  it('keeps short paths and cuts long ones to 30 points, first and last included', () => {
    const path = Array.from({ length: 100 }, (_, i) => ({ lat: i, lng: i }))
    assert.equal(thumbnail(path.slice(0, 10)).length, 10)
    const t = thumbnail(path)
    assert.equal(t.length, 30)
    assert.deepEqual(t[0], path[0])
    assert.deepEqual(t.at(-1), path.at(-1))
  })
})
