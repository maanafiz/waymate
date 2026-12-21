import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { decodePath, encodePath } from './polyline.js'

// Google's own example from the polyline algorithm docs.
const GOOGLE_EXAMPLE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@'
const GOOGLE_POINTS = [
  { lat: 38.5, lng: -120.2 },
  { lat: 40.7, lng: -120.95 },
  { lat: 43.252, lng: -126.453 },
]

describe('polyline', () => {
  it("encodes Google's documented example", () => {
    assert.equal(encodePath(GOOGLE_POINTS), GOOGLE_EXAMPLE)
  })

  it("decodes Google's documented example into our LatLng shape", () => {
    assert.deepEqual(decodePath(GOOGLE_EXAMPLE), GOOGLE_POINTS)
  })

  it('round-trips a St. John\'s path at 5-decimal precision', () => {
    const path = [
      { lat: 47.57271, lng: -52.73322 },
      { lat: 47.56054, lng: -52.75251 },
      { lat: 47.61861, lng: -52.75193 },
    ]
    assert.deepEqual(decodePath(encodePath(path)), path)
  })

  it('handles an empty path', () => {
    assert.equal(encodePath([]), '')
    assert.deepEqual(decodePath(''), [])
  })
})
