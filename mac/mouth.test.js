import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TongueTracker, mouthFeatures, readMouth } from './mouth.js'

// Synthetic colour patches, not recorded camera frames.
function patch(pose, brightness = 1) {
  const pixels = new Uint8ClampedArray(40 * 24 * 4)
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 40; x++) {
      let color = [175, 130, 100]
      if (Math.abs(x - 19.5) < 11 && y < 8) color = [164, 81, 83]
      if (pose !== 'rest' && Math.abs(x - 19.5) < 9 && y >= 4 && y < 13)
        color = [42, 22, 21]
      if (pose === 'out' && Math.abs(x - 19.5) < 7 && y >= 5 && y <= 19)
        color = [192, 98, 110]
      pixels.set(
        color.map((c) => c * brightness),
        (y * 40 + x) * 4,
      )
    }
  }
  return mouthFeatures(pixels)
}
const rest = patch('rest'),
  open = patch('open'),
  out = patch('out')
function fixture() {
  let now = 0
  const mouth = new TongueTracker()
  function hold(sample, count = 1, dt = 100) {
    for (let i = 0; i < count; i++) mouth.update(sample, (now += dt))
    return mouth.active
  }
  for (const pose of [rest, open, out]) assert.equal(hold(pose, 21), false)
  assert.ok(mouth.trained)
  return { mouth, hold }
}

test('B learns three poses, requires neutral and ignores jaw opening and brief motion', () => {
  const { mouth, hold } = fixture()
  assert.equal(hold(out, 7), false)
  assert.equal(hold(rest, 3), false)
  assert.ok(mouth.available)
  assert.equal(hold(open, 10), false)
  assert.equal(hold(out, 2), false)
  assert.equal(hold(open), false)
  assert.equal(hold(patch('out', 0.85), 3), true)
  assert.equal(hold(rest, 2), true)
  assert.equal(hold(out, 20), true)
  assert.equal(hold(rest, 3), false)
  assert.equal(hold(out, 3), true)
})
test('loss, frozen video, and mode resets require a new closed-mouth observation', () => {
  const { mouth, hold } = fixture()
  for (const interrupt of [
    () => hold(null),
    () => hold(out, 1, 510),
    () => mouth.reset(),
  ]) {
    hold(rest, 4)
    assert.equal(hold(out, 4), true)
    interrupt()
    assert.equal(mouth.available, false)
    assert.equal(hold(out, 6), false)
  }
})
test('rejects repeated calibration poses, missing faces and dark frames', () => {
  const m = new TongueTracker()
  let time = 0
  for (const sample of [rest, rest, open, open])
    for (let i = 0; i < 21; i++) m.update(sample, (time += 100))
  assert.equal(m.trained, false)
  assert.equal(m.poses.length, 2)
  assert.equal(readMouth(null, null, null), null)
  assert.equal(patch('out', 0.03), null)
})

test('setup progress restarts on loss and retry feedback stays visible', () => {
  const tracker = new TongueTracker()
  for (let t = 100; t <= 1100; t += 100) tracker.update(rest, t)
  assert.ok(tracker.progress > 0.5)
  tracker.update(null, 1200)
  assert.equal(tracker.progress, 0)
  for (let t = 1300; t <= 5400; t += 100) tracker.update(rest, t)
  assert.match(tracker.update(rest, 5500), /Open wider/)
  assert.equal(tracker.trained, false)
})
