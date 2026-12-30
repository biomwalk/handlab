import { clamp, pinchRatio } from './tracking.js'

// A contact belongs to one finger until the thumb comes away. Opening
// before the next press prevents a slide across the fingers firing twice.
export class Thumb {
  active = null
  ready = false
  freeze = false

  update(hand, selectSensitivity = 0.5) {
    if (!hand) {
      this.active = null
      this.ready = this.freeze = false
      return
    }
    const index = pinchRatio(hand, 8)
    const middle = pinchRatio(hand, 12)
    if (this.active && (this.active === 'move' ? middle : index) > 0.56) {
      this.active = null
      this.freeze = false
    }
    if (this.active) return
    if (index > 0.62 && middle > 0.56) this.ready = true
    this.freeze = this.ready && index < 0.62 && index < middle
    // Choose the nearer finger first so a loose Select threshold can't
    // turn a partial middle pinch into a click. Distances are palm widths.
    const moving = middle < index
    const selectAt = 0.36 + 0.24 * (clamp(selectSensitivity) - 0.5)
    if (!this.ready || (moving ? middle >= 0.36 : index >= selectAt)) return
    this.ready = false
    this.active = moving ? 'move' : 'shoot'
    this.freeze = this.active === 'shoot'
    return this.active
  }
}

export class Player {
  position = [0.38, 0.73]
  destination = null
  pressedAt = null
  steering = false
  facing = 1
  stride = 0
  moving = false
  flashUntil = 0

  press(point, now) {
    if (!point || this.pressedAt !== null) return
    this.pressedAt = now
    this.destination = [...point]
    this.flashUntil = now + 300
  }

  release(cancel = false) {
    this.pressedAt = null
    this.steering = false
    if (cancel) {
      this.destination = null
      this.moving = false
      this.flashUntil = 0
    }
  }

  advance(now, dt, aim, [width, height]) {
    // Start moving immediately, but ignore aim drift during a short tap.
    this.steering = this.pressedAt !== null && now - this.pressedAt >= 170
    if (this.steering && aim) this.destination = [...aim]
    this.moving = false
    if (!this.destination || !width || !height) return
    const [u, v] = this.destination
    const dx = clamp(u * width, 25, width - 25) - this.position[0] * width
    const dy = clamp(v * height, 30, height - 22) - this.position[1] * height
    const remaining = Math.hypot(dx, dy)
    if (remaining <= (this.steering ? 6 : 1)) {
      this.destination = null
      return
    }
    const speed = clamp(Math.min(width, height) * 0.58, 160, 430)
    const travel = Math.min(remaining, (speed * dt) / 1000)
    this.position[0] += (dx * travel) / remaining / width
    this.position[1] += (dy * travel) / remaining / height
    if (Math.abs(dx) > 4) this.facing = Math.sign(dx)
    this.stride += travel / 12
    this.moving = travel > 0
    if (travel === remaining) this.destination = null
  }
}
