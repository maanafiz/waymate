import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { tripRequestSchema } from './schemas.js'

const home = { label: 'Home', lat: 47.56, lng: -52.71 }
const fuel = { label: 'Irving', lat: 47.55, lng: -52.73 }

describe('tripRequestSchema: stop minutes', () => {
  it('accepts whole minutes from 0 to 240, or none', () => {
    for (const minutes of [0, 5, 240, undefined]) {
      assert.equal(tripRequestSchema.safeParse({ from: home, stops: [{ ...fuel, minutes }], to: home }).success, true)
    }
  })

  it('rejects negative, fractional or over 240', () => {
    for (const minutes of [-5, 2.5, 241]) {
      assert.equal(tripRequestSchema.safeParse({ from: home, stops: [{ ...fuel, minutes }], to: home }).success, false)
    }
  })

  it('the destination takes no minutes', () => {
    const parsed = tripRequestSchema.parse({ from: home, to: { ...home, minutes: 30 } })
    assert.equal('minutes' in parsed.to, false)
  })
})
