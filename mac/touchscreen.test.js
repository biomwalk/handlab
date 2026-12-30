import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Touchscreen, ShortReach, screenMap } from './touchscreen.js'

const rectangle = [
  [0.25, 0.2],
  [0.8, 0.2],
  [0.8, 0.76],
  [0.25, 0.76],
]
const tip = ([x, y]) => ({ x: 1 - x, y })
const unit = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
]
function near(actual, expected) {
  assert.ok(
    actual.every((v, i) => Math.abs(v - expected[i]) < 1e-8),
    actual + ' vs ' + expected,
  )
}
test('projected corners, borders and interior invert the camera tilt', () => {
  function project([x, y]) {
    const depth = 1 + 0.23 * x - 0.14 * y
    return [
      (0.2 + 0.64 * x + 0.05 * y) / depth,
      (0.1 + 0.08 * x + 0.58 * y) / depth,
    ]
  }
  const map = screenMap(unit.map(project))
  for (const x of [0, 0.1, 0.25, 0.5, 0.85, 1])
    for (const y of [0, 0.15, 0.5, 0.75, 1]) near(map(project([x, y])), [x, y])
  for (const p of [
    [-0.2, 0.5],
    [0.45, 1.3],
    [1.2, -0.1],
    [-0.1, -0.1],
  ]) {
    near(
      map(project(p)),
      p.map((v) => Math.min(1, Math.max(0, v))),
    )
  }
})
test('invalid and crossed corners cannot create a map', () => {
  const [a, b, c, d] = rectangle
  for (const corners of [
    [a, b],
    [a, b, c, c],
    [a, b, d, c],
    [a, c, b, d],
    [a, b, [0.45, 0.31], d],
    [a, [0.26, 0.2], c, d],
  ])
    assert.equal(screenMap(corners), null)
})
test('four separate steady holds, interruption recovery, mirrored input and edge lock', () => {
  const touch = new Touchscreen()
  const hold = (p, n = 17) => {
    for (let i = 0; i < n; i++) touch.calibrate(tip(p), 50)
  }
  const [a, b, c, d] = rectangle
  hold(a)
  assert.equal(touch.progress, 0)
  touch.started = true
  hold(a, 16)
  touch.calibrate(null, 50)
  assert.equal(touch.progress, 0)
  hold(a, 12)
  hold(b, 1)
  assert.equal(touch.corners.length, 0)
  hold(a, 40)
  hold(d)
  assert.equal(touch.corners.length, 1)
  hold(b)
  hold(c)
  hold(b)
  assert.equal(touch.aim(tip(a)), null)
  hold(d)
  for (let i = 0; i < 4; i++)
    assert.deepEqual(touch.aim(tip(rectangle[i])), unit[i])
  near(touch.aim(tip([0.525, 0.48])), [0.5, 0.5])
  assert.deepEqual(touch.aim(tip([0.98, 0.95])), [1, 1])
  assert.equal(touch.aim(null), null)
  assert.equal(touch.aim({ x: NaN, y: 0 }), null)
  near(touch.aim(tip([0.525, 0.48])), [0.5, 0.5])
})

test('short span maps three inches across the game with proportional height and fixed center', () => {
  const touch = new ShortReach()
  const left = [0.62, 0.43]
  const right = [0.68, 0.43]
  const hold = (p, n = 19) => {
    for (let i = 0; i < n; i++) touch.calibrate(tip(p), 50)
  }
  hold(left)
  assert.equal(touch.endpoints.length, 0)
  touch.started = true
  hold(left, 12)
  touch.calibrate(null, 50)
  assert.equal(touch.progress, 0)
  hold(left, 40)
  hold([0.6, 0.43])
  hold([0.68, 0.6])
  assert.equal(touch.endpoints.length, 1)
  assert.equal(touch.aim(tip(right)), null)
  hold(right)
  const cameraAspect = 16 / 9
  const screenAspect = 1512 / 982
  touch.setRange(3, cameraAspect, screenAspect)
  const mid = [0.65, 0.43]
  const halfHeight = (0.03 * cameraAspect) / screenAspect
  near(touch.aim(tip(mid)), [0.5, 0.5])
  near(touch.aim(tip(left)), [0, 0.5])
  near(touch.aim(tip(right)), [1, 0.5])
  assert.deepEqual(touch.aim(tip([0.62, 0.43 - halfHeight])), [0, 0])
  assert.deepEqual(touch.aim(tip([0.68, 0.43 + halfHeight])), [1, 1])
  assert.deepEqual(touch.aim(tip([0.2, 0.9])), [0, 1])
  touch.setRange(4, cameraAspect, screenAspect)
  near(touch.aim(tip(left)), [0.125, 0.5])
  touch.setRange(1, cameraAspect, screenAspect)
  near(touch.aim(tip(mid)), [0.5, 0.5])
  near(touch.aim(tip([0.66, 0.43])), [1, 0.5])
  assert.equal(touch.aim(null), null)
})
