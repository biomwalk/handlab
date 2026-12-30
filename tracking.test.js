import { Thumb } from './movement.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  Fingers,
  CastKeys,
  ThumbAndPinky,
  flexion,
  handAim,
  FingertipCenter,
  smoothPoint,
  fitGaze,
  eyeFeatures,
  hands,
  indexDirection,
  Laser,
} from './tracking.js'
import { Calibration } from './calibration.js'
const open = [0, 0, 0, 0]
test('left thumb through pinky map to QWERD and right pinky stays F', () => {
  const hand = (tip) => {
    const points = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }))
    for (const base of [5, 9, 13, 17]) {
      for (let i = 0; i < 4; i++) points[base + i].y = -1 - i
    }
    points[5].x = 0.25
    points[4].x = tip === 4 ? 0.08 : 0.4
    if (tip > 4) points[tip] = { x: 0, y: 0, z: 1 }
    return points
  }
  const keys = new CastKeys()
  for (const [i, tip] of [4, 8, 12, 16, 20, 20].entries()) {
    const left = i === 5 ? hand() : hand(tip)
    const right = i === 5 ? hand(tip) : hand()
    keys.update(hand(), hand(), 0.55)
    assert.deepEqual(keys.update(left, right, 0.55), [i])
    assert.deepEqual(keys.update(left, right, 0.55), [])
    assert.deepEqual(
      keys.down,
      Array.from('QWERDF', (_, j) => j === i),
    )
    assert.equal(keys.values.indexOf(Math.max(...keys.values)), i)
    keys.update(hand(), hand(), 0.55)
    assert.ok(!keys.down.some(Boolean))
  }
  assert.deepEqual(keys.update(hand(20), hand(20), 0.55), [4, 5])
  keys.update(undefined, hand(20), 0.55)
  assert.deepEqual(keys.down, [false, false, false, false, false, true])
})
test('Fingertip recenter requires a steady hold, then preserves mirrored aim and gain', () => {
  const cal = new FingertipCenter()
  const tip = { x: 0.46, y: 0.6 }
  for (const interruption of [null, { x: 0.35, y: 0.6 }]) {
    for (let i = 0; i < 16; i++) cal.calibrate(tip, 50)
    assert.equal(cal.center, null)
    cal.calibrate(interruption, 50)
    assert.equal(cal.progress, 0)
  }
  cal.calibrate({ x: 0.47, y: 0.59 }, 50)
  for (let i = 0; i < 16; i++) cal.calibrate(tip, 50)
  assert.equal(cal.progress, 1)
  assert.deepEqual(handAim(tip, 0.82, false, cal.center), [0.5, 0.5])
  const shift = { x: 0.42, y: 0.65 }
  const [x, y] = handAim(shift, 0.5, false, cal.center)
  assert.ok(x > 0.5 && y > 0.5)
  assert.ok(handAim(shift, 0.82, false, cal.center)[0] > x)
})
test('laser responds to wrist angle, not whole hand translation', () => {
  const pose = (x, dx, dy) => {
    const points = []
    for (let i = 0; i <= 3; i++)
      points[5 + i] = { x: x + dx * i, y: dy * i, z: -0.025 * i }
    return indexDirection(points)
  }
  const laser = new Laser()
  const neutral = pose(0, 0, 0)
  assert.equal(laser.aim(neutral, 0.5, 1.6), null)
  for (let i = 0; i < 20; i++) laser.calibrate(neutral, 50)
  assert.deepEqual(laser.aim(pose(0.2, 0, 0), 0.5, 1.6), [0.5, 0.5])
  const right = pose(0, -0.005, 0)
  const [x, y] = laser.aim(right, 0.5, 1.6)
  assert.ok(x > 0.7 && y === 0.5)
  assert.ok(laser.aim(right, 1, 1.6)[0] > x)
  assert.ok(laser.aim(pose(0, 0, -0.005), 0.5, 1.6)[1] < 0.25)
  assert.equal(laser.aim(null, 0.5, 1.6), null)
})
test('laser centers on a tilted finger after a steady hold and ignores a curl', () => {
  const laser = new Laser()
  const tilted = [0.36, -0.48, -0.8]
  laser.calibrate(tilted, 50)
  laser.calibrate([0, 0, -1], 50)
  assert.equal(laser.progress, 0)
  for (let i = 0; i < 18; i++) laser.calibrate(tilted, 50)
  assert.ok(laser.aim(tilted, 0.5, 1.5).every((v) => Math.abs(v - 0.5) < 1e-9))
  const world = [0, 1, 2, 1].map((y) => ({ x: 0, y, z: 0 }))
  assert.equal(indexDirection([...Array(5), ...world]), null)
})
test('only the left pinky triggers at 80% of the usual curl threshold', () => {
  for (const sensitivity of [0, 0.55, 1]) {
    const threshold = 0.86 - 0.58 * sensitivity
    const f = new Fingers()
    f.update(open, sensitivity)
    const curl = (ratio) =>
      f.update(
        open.map(() => threshold * ratio),
        sensitivity,
      )
    for (let j = 0; j < 10; j++) assert.deepEqual(curl(0.799), [])
    assert.deepEqual(curl(0.801), [0])
    for (let j = 0; j < 10; j++) assert.deepEqual(curl(0.999), [])
    assert.deepEqual(curl(1.001), [1, 2, 3])
    f.update(open, sensitivity)
    // The input filter takes two frames to settle after release.
    assert.deepEqual(curl(0.9), [])
    assert.deepEqual(curl(0.9), [0])
  }
})
test('pinky, ring, middle, index each trigger the correct key once until release', () => {
  for (const [k, i] of [17, 13, 9, 5].entries()) {
    const hand = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }))
    for (const m of [17, 13, 9, 5]) {
      for (let j = 0; j <= 3; j++) hand[m + j].y = -1 - j
    }
    const f = new Fingers()
    f.update(flexion(hand), 0.55)
    hand[i + 3] = { x: 0, y: 0, z: 1 }
    assert.deepEqual(f.update(flexion(hand), 0.55), [k])
    for (let j = 0; j < 9; j++)
      assert.deepEqual(f.update(flexion(hand), 0.55), [])
    f.update(open, 0.55)
    assert.deepEqual(f.update(flexion(hand), 0.55), [k])
  }
})
test('curl on first detection is ignored, a partial neighboring curl is suppressed', () => {
  const f = new Fingers()
  for (let j = 0; j < 5; j++) assert.deepEqual(f.update([1, 1, 1, 1], 0.55), [])
  f.update(open, 0.55)
  assert.deepEqual(f.update([1, 0.56, 0.1, 0.1], 0.55), [0])
  for (let j = 0; j < 6; j++)
    assert.deepEqual(f.update([1, 0.56, 0.1, 0.1], 0.55), [])
})
test('mirrored aim, swap, smoothing and handedness', () => {
  const p = { x: 0.27, y: 0.45 }
  assert.deepEqual(handAim(p, 0.5, false), [0.5, 0.5])
  assert.deepEqual(handAim({ x: 0.73, y: 0.45 }, 0.5, true), [0.5, 0.5])
  assert.deepEqual(handAim({ x: 0, y: 1 }, 0.5, false), [1, 1])
  const smoothed = smoothPoint([0, 0], [1, 1], 0.6, 32)
  assert.ok(smoothed[0] > 0.1 && smoothed[0] < 0.6)
  const frame = {
    landmarks: [[p]],
    worldLandmarks: [[p]],
    handedness: [[{ categoryName: 'Right' }]],
  }
  assert.equal(hands(frame, false).right.lm[0], p)
  assert.equal(hands(frame, true).left.lm[0], p)
})
test('gaze model rejects missing eye features and flat calibration', () => {
  assert.equal(eyeFeatures([], 1.77), null)
  assert.equal(
    fitGaze([
      [0, 0, 0, 0],
      [0, 0, 1, 1],
    ]),
    null,
  )
})
test('nine fixations fit a map, four held-out points measure prediction error', () => {
  const cal = new Calibration()
  let result
  for (let t = 0; t < 500 && !result; t++) {
    const [x, y] = cal.point
    result = cal.tick([x * 0.12 - 0.03, y * 0.08 + 0.01], 50, [800, 500])
  }
  assert.equal(cal.samples.length, 9)
  assert.equal(result.errors.length, 4)
  assert.ok(result.errors.every((e) => e < 10))
})

test('Q and F require opening first and work independently through a held move', () => {
  const hand = (fold = false, curl = false) => {
    const points = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }))
    points[5].x = 1
    points[4].x = fold ? 0.4 : 1.75
    for (let j = 0; j < 4; j++) points[17 + j].y = -1 - j
    points[5].y = -1
    if (curl) points[20] = { x: 0, y: 0, z: 1 }
    return points
  }
  const left = hand(),
    right = hand()
  const keys = new ThumbAndPinky()
  assert.deepEqual(keys.update(hand(true), hand(false, true), 0.55), [])
  keys.update(left, right, 0.55)
  keys.update(left, right, 0.55)
  assert.deepEqual(keys.update(hand(true), right, 0.55), [0])
  assert.deepEqual(keys.down, [true, false])
  const move = new Thumb()
  move.update(right)
  const bent = hand(false, true)
  bent[12] = { ...bent[4] }
  assert.equal(move.update(bent), 'move')
  assert.deepEqual(keys.update(hand(true), bent, 0.55), [1])
  assert.deepEqual(keys.down, [true, true])
  for (let j = 0; j < 12; j++)
    assert.deepEqual(keys.update(hand(true), bent, 0.55), [])
  assert.equal(move.active, 'move')
  keys.update(undefined, bent, 0.55)
  assert.deepEqual(keys.down, [false, true])
  keys.update(hand(true), undefined, 0.55)
  assert.deepEqual(keys.down, [false, false])
})
