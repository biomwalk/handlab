import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTrackers } from './trackers.js'
import { CastKeys } from '../tracking.js'

test('Mouse uses only the one-hand detector and ignores handedness changes', async () => {
  const calls = []
  const detect = await createTrackers(async (limit) => ({
    detectForVideo(frame) {
      calls.push(limit)
      const visible = frame.slice(0, limit)
      return {
        landmarks: visible.map((h) => h.points),
        worldLandmarks: visible.map((h) => h.points),
        handedness: visible.map((h) => [{ categoryName: h.label }]),
      }
    },
  }))
  const hand = (label, fold) => {
    const points = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }))
    points[5].x = 1
    points[4].x = fold ? 0.4 : 1.75
    return { points, label }
  }
  const left = hand('Left', false)
  const right = hand('Right', true)
  const keys = new CastKeys()
  const cast = (frame, now) => {
    const tracked = detect(frame, now, true)
    assert.equal(tracked.right, null)
    return keys.update(tracked.left?.world, tracked.right?.world, 0.72)
  }
  assert.deepEqual(cast([left], 10), [])
  assert.deepEqual(cast([right], 20), [0])
  assert.deepEqual(cast([right], 30), [])
  assert.deepEqual(cast([], 40), [])
  assert.ok(!keys.down.some(Boolean))
  assert.deepEqual(cast([right], 50), [])
  const both = detect([right, left], 60, false)
  assert.equal(both.left.world, left.points)
  assert.equal(both.right.world, right.points)
  assert.deepEqual(calls, [1, 1, 1, 1, 1, 2])
})
