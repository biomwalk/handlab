import { clamp, medianPoint } from '../tracking.js'

const cornerNames = ['Top left', 'Top right', 'Bottom right', 'Bottom left']
const cross = ([ax, ay], [bx, by], [x, y]) =>
  (bx - ax) * (y - ay) - (by - ay) * (x - ax)

// Mirrored camera coordinates, clockwise from the top left. Scale the
// signed edge distances at the diagonal intersection (the true projected
// center). Each ratio of opposite edges is one coordinate of the inverse
// perspective transform. Clip before dividing to avoid flipping outside.
export function screenMap(corners) {
  if (corners.length !== 4) return null
  const [a, b, c, d] = corners
  if (
    b[0] - a[0] < 0.1 ||
    c[0] - d[0] < 0.1 ||
    d[1] - a[1] < 0.1 ||
    c[1] - b[1] < 0.1
  )
    return null
  for (let i = 0; i < 4; i++) {
    if (
      !(cross(corners[i], corners[(i + 1) % 4], corners[(i + 2) % 4]) > 0.008)
    )
      return null
  }
  const t = cross(b, d, a) / (cross(b, d, a) - cross(b, d, c))
  const center = a.map((v, i) => v + t * (c[i] - v))
  function edge(p, q) {
    const scale = cross(p, q, center)
    return (point) => cross(p, q, point) / scale
  }
  const left = edge(d, a),
    right = edge(b, c),
    top = edge(a, b),
    bottom = edge(c, d)
  const axis = (near, far) =>
    near <= 1e-8 ? 0 : far <= 1e-8 ? 1 : clamp(near / (near + far))
  return (point) => [
    axis(left(point), right(point)),
    axis(top(point), bottom(point)),
  ]
}

class Calibration {
  corners = []
  samples = []
  elapsed = 0
  map = null
  started = false
  error = ''
  get progress() {
    return clamp(this.elapsed / 850)
  }
  aim(tip) {
    if (!this.map || !tip || !Number.isFinite(tip.x) || !Number.isFinite(tip.y))
      return null
    return this.map([1 - tip.x, tip.y])
  }
  hold(point, dt, tolerance) {
    const first = this.samples[0]
    if (
      this.error ||
      (first &&
        Math.hypot(point[0] - first[0], point[1] - first[1]) > tolerance)
    ) {
      this.samples = []
      this.elapsed = 0
      return null
    }
    this.samples.push(point)
    this.elapsed += Math.min(dt, 100)
    if (this.progress < 1 || this.samples.length < 6) return null
    const sample = medianPoint(this.samples)
    this.samples = []
    this.elapsed = 0
    return sample
  }
}

export class Touchscreen extends Calibration {
  get prompt() {
    if (!this.started) return 'Click Calibrate to set your four corners.'
    if (this.map)
      return 'Calibrated. Move your right fingertip at the same distance.'
    const i = this.corners.length
    return `${i + 1} / 4 · ${cornerNames[i]} · ${this.error || 'Hold steady until the ring fills.'}`
  }
  calibrate(tip, dt) {
    if (!this.started || this.map) return
    const point = tip && [1 - tip.x, tip.y]
    const [a, b, c] = this.corners
    let valid = point && point.every((v) => v >= 0 && v <= 1)
    this.error = valid ? '' : 'Extend your right index with your thumb apart.'
    if (valid && a) {
      const [x, y] = point
      if (!b) valid = x >= a[0] + 0.1
      else if (!c) valid = y >= b[1] + 0.1 && cross(a, b, point) > 0.008
      else valid = x <= c[0] - 0.1 && y >= a[1] + 0.1
      if (!valid)
        this.error = c
          ? 'Move farther left, below your first point.'
          : b
            ? 'Move farther down.'
            : 'Move farther right.'
      else if (c && !screenMap([...this.corners, point])) {
        valid = false
        this.error = 'Move farther left and down, or restart.'
      }
    }
    const sample = this.hold(point, dt, 0.025)
    if (!sample) return
    this.corners.push(sample)
    if (this.corners.length !== 4) return
    this.map = screenMap(this.corners)
    if (!this.map) {
      this.corners.pop()
      this.error = 'Move farther left and down, or restart.'
    }
  }
}

// The two fingertip holds establish a local scale at the user's actual
// hand depth. Screen dimensions alone can't tell us inches in camera space.
export class ShortReach extends Calibration {
  static referenceInches = 3
  endpoints = []
  get prompt() {
    if (!this.started) return 'Click Calibrate to set a three-inch span.'
    if (this.map)
      return 'Ready. Move within the green box at the same distance.'
    const i = this.endpoints.length
    return `${i + 1} / 2 · ${i ? 'Right' : 'Left'} edge · ${this.error || 'Hold steady until the ring fills.'}`
  }
  calibrate(tip, dt) {
    if (!this.started || this.map) return
    const point = tip && [1 - tip.x, tip.y]
    const left = this.endpoints[0]
    this.error = ''
    if (!point || !point.every((v) => v >= 0 && v <= 1))
      this.error = 'Extend your right index with your thumb apart.'
    else if (left && point[0] - left[0] < 0.025)
      this.error = 'Move three inches to the right.'
    else if (left && Math.abs(point[1] - left[1]) > 0.6 * (point[0] - left[0]))
      this.error = 'Move level with the first dot.'
    const sample = this.hold(point, dt, 0.012)
    if (!sample) return
    this.endpoints.push(sample)
    if (left) this.setRange(ShortReach.referenceInches, 16 / 9, 16 / 9)
  }
  setRange(inches, cameraAspect, screenAspect) {
    if (this.endpoints.length !== 2) return
    const [a, b] = this.endpoints
    const x = (a[0] + b[0]) / 2,
      y = (a[1] + b[1]) / 2
    const w = ((b[0] - a[0]) * inches) / ShortReach.referenceInches
    const h = (w * cameraAspect) / screenAspect
    const l = x - w / 2,
      r = x + w / 2,
      t = y - h / 2,
      bottom = y + h / 2
    this.corners = [
      [l, t],
      [r, t],
      [r, bottom],
      [l, bottom],
    ]
    const axis = (v) => (v < 1e-8 ? 0 : v > 1 - 1e-8 ? 1 : clamp(v))
    this.map = ([u, v]) => [axis(0.5 + (u - x) / w), axis(0.5 + (v - y) / h)]
  }
}
