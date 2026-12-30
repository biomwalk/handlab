import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CurlSettings } from './curl.js'
import { CastKeys } from './tracking.js'

test('left hand changes preserve offsets and never affect F, even after clamping and restoring', () => {
  const a = new CurlSettings()
  assert.deepEqual(a.levels, [55, 55, 55, 55, 55, 66])
  a.set(1, 72)
  a.set(2, 45)
  a.set(5, 81)
  a.set(-1, 100)
  assert.deepEqual(a.levels, [100, 100, 90, 100, 100, 81])
  const b = new CurlSettings()
  assert.ok(b.restore(a.saved))
  b.set(-1, 30)
  assert.deepEqual(b.levels, [30, 47, 20, 30, 30, 81])
  assert.equal(b.restore([0, 0, 0, null, 0, 0, 0]), false)
  assert.deepEqual(b.levels, [30, 47, 20, 30, 30, 81])
})

function hand(curl) {
  const points = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }))
  const angle = 0.42 + 1.62 * curl
  for (const i of [5, 9, 13, 17]) {
    points[i].y = -1
    points[i + 1].y = -2
    points[i + 3] = { x: 0, y: -2 - Math.cos(angle), z: Math.sin(angle) }
  }
  points[17].x = 0.001
  points[4].x = (curl * 0.78 - 0.24) * 0.001
  return points
}

test('identical partial bends trigger only the selected finger, including both pinkies', () => {
  const open = hand(0),
    bent = hand(0.52)
  for (let finger = 0; finger < 6; finger++) {
    const keys = new CastKeys()
    const levels = Array.from('QWERDF', (_, i) => (i === finger ? 1 : 0))
    keys.update(open, open, levels)
    const presses = []
    for (let i = 0; i < 8; i++) presses.push(...keys.update(bent, bent, levels))
    assert.deepEqual(presses, [finger])
    assert.deepEqual(keys.down, levels.map(Boolean))
    for (let i = 0; i < 4; i++) keys.update(open, open, levels)
    assert.equal(keys.down.some(Boolean), false)
  }
})

test('at the default split a modest pinky curl fires F but not D', () => {
  const keys = new CastKeys()
  const levels = new CurlSettings().levels.map((v) => v / 100)
  keys.update(hand(0), hand(0), levels)
  const bent = hand(0.41)
  const presses = []
  for (let i = 0; i < 10; i++) presses.push(...keys.update(bent, bent, levels))
  assert.deepEqual(presses, [5])
})
