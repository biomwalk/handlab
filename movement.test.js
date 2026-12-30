import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Player, Thumb } from './movement.js'

const hand = (index, middle) => {
  const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }))
  world[17].x = 1
  world[8].x = index
  world[12].y = middle
  return world
}

test('thumb contact chooses one action until release, including noisy holds', () => {
  const thumb = new Thumb()
  assert.equal(thumb.update(hand(1, 0.1)), undefined)
  thumb.update(hand(1, 1))
  assert.equal(thumb.update(hand(1, 0.2)), 'move')
  for (const distance of [0.28, 0.39, 0.18, 0.49]) {
    assert.equal(thumb.update(hand(0.26, distance)), undefined)
    assert.equal(thumb.active, 'move')
    assert.equal(thumb.freeze, false)
  }
  thumb.update(hand(0.22, 0.8))
  assert.equal(thumb.active, null)
  thumb.update(hand(0.9, 0.8))
  assert.equal(thumb.update(hand(0.24, 0.8)), 'shoot')
  assert.equal(thumb.freeze, true)
  thumb.update(null)
  assert.equal(thumb.active, null)
  assert.equal(thumb.update(hand(0.8, 0.2)), undefined)
})
test('tap keeps first destination when aim moves, then stops exactly there', () => {
  const p = new Player()
  p.press([0.85, 0.2], 0)
  p.advance(90, 90, [0.2, 0.2], [800, 500])
  assert.deepEqual(p.destination, [0.85, 0.2])
  p.release()
  for (let n = 1; n < 100; n++) p.advance(n * 45, 45, [0, 1], [800, 500])
  assert.ok(Math.hypot(p.position[0] - 0.85, p.position[1] - 0.2) < 0.002)
  assert.equal(p.moving, false)
})
test('hold steers continuously, release commits the final destination, cancel stops', () => {
  const p = new Player()
  p.press([0.85, 0.2], 30)
  p.advance(240, 50, [0.2, 0.2], [800, 500])
  assert.equal(p.steering, true)
  assert.deepEqual(p.destination, [0.2, 0.2])
  p.advance(300, 60, [0.3, 0.7], [800, 500])
  p.release()
  p.advance(400, 100, [0.5, 0.5], [800, 500])
  assert.deepEqual(p.destination, [0.3, 0.7])
  p.release(true)
  const last = [...p.position]
  p.advance(500, 100, [0.5, 0.5], [800, 500])
  assert.deepEqual(p.position, last)
  assert.equal(p.steering, false)
})

test('Select sensitivity only changes the index pinch threshold', () => {
  const tap = (index, middle, level) => {
    const thumb = new Thumb()
    thumb.update(hand(1, 1), level)
    return thumb.update(hand(index, middle), level)
  }
  assert.equal(tap(0.4, 0.8), undefined)
  assert.equal(tap(0.4, 0.8, 0.5), undefined)
  assert.equal(tap(0.4, 0.8, 0.75), 'shoot')
  assert.equal(tap(0.43, 0.8, 0.75), undefined)
  assert.equal(tap(0.33, 0.8, 0), undefined)
  assert.equal(tap(0.33, 0.8, 0.5), 'shoot')
  for (const level of [0, 0.5, 0.75, 1]) {
    assert.equal(tap(0.8, 0.35, level), 'move')
    assert.equal(tap(0.8, 0.37, level), undefined)
    assert.equal(tap(0.41, 0.38, level), undefined)
    assert.equal(tap(0.32, 0.29, level), 'move')
  }
  assert.equal(tap(0.3, 0.33, 0), undefined)
})

test('light Select pinch locks aim until released and requires reopening to repeat', () => {
  const thumb = new Thumb()
  const update = (i, m = 1) => thumb.update(hand(i, m), 1)
  assert.equal(update(0.44), undefined)
  update(0.9)
  assert.equal(update(0.44), 'shoot')
  for (const gap of [0.49, 0.46, 0.54]) {
    assert.equal(update(gap, 0.29), undefined)
    assert.equal(thumb.active, 'shoot')
    assert.equal(thumb.freeze, true)
  }
  update(0.58)
  assert.equal(thumb.active, null)
  assert.equal(thumb.freeze, false)
  assert.equal(update(0.44), undefined)
  update(0.7)
  assert.equal(update(0.44), 'shoot')
  thumb.update(null, 1)
  assert.equal(thumb.active, null)
  assert.equal(update(0.4), undefined)
})
