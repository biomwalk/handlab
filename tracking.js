export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v))
const delta = (a, b) => [a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0)]
const norm = (v) => Math.hypot(...v)
const distance = (a, b) => norm(delta(a, b))
const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0)
const angle = (a, b) =>
  Math.acos(clamp(dot(a, b) / (norm(a) * norm(b) || 1), -1, 1))

// Compare the distal phalanx to the palm in 3D, independent of the wrist pose.
export function flexion(points) {
  return [17, 13, 9, 5].map((i) => {
    const palm = delta(points[i], points[0])
    const base = delta(points[i + 1], points[i])
    const tip = delta(points[i + 3], points[i + 1])
    return clamp(
      (angle(palm, tip) * 0.75 + angle(base, tip) * 0.25 - 0.42) / 1.62,
    )
  })
}
// Accept a uniform level for existing callers or six levels in Q W E R D F order.
function curlThreshold(sensitivity, key) {
  const level = typeof sensitivity === 'number' ? sensitivity : sensitivity[key]
  return 0.86 - 0.58 * level
}
export class Fingers {
  constructor() {
    this.values = [0, 0, 0, 0]
    this.armed = [false, false, false, false]
    this.down = [false, false, false, false]
  }
  update(values, sensitivity) {
    const pressed = []
    this.values = values.map((n, i) => this.values[i] * 0.28 + n * 0.72)
    this.values.forEach((v, i) => {
      const threshold = curlThreshold(sensitivity, 4 - i)
      // The left pinky needs 20% less curl. Keep the release point unchanged.
      const pressThreshold = i === 0 ? threshold * 0.8 : threshold
      // Ring and pinky often follow one another through a partial bend.
      const neighbor = Math.max(
        this.values[i - 1] || 0,
        this.values[i + 1] || 0,
      )
      if (v < threshold * 0.61) {
        this.armed[i] = true
        this.down[i] = false
      } else if (
        this.armed[i] &&
        v >= pressThreshold + 0.15 * Math.max(0, neighbor - v)
      ) {
        this.down[i] = true
        this.armed[i] = false
        pressed.push(i)
      }
    })
    return pressed
  }
}
export function pinchRatio(lm, tip = 8) {
  return distance(lm[4], lm[tip]) / Math.max(0.001, distance(lm[5], lm[17]))
}

// Thumb crosses the palm from the index knuckle toward the pinky. Measure
// that travel in palm widths so wrist orientation and distance don't matter.
export function thumbCurl(lm) {
  const axis = delta(lm[17], lm[5])
  const width2 = dot(axis, axis)
  if (width2 < 1e-8) return null
  const across = dot(delta(lm[4], lm[5]), axis) / width2
  return clamp((across + 0.24) / 0.78)
}

// The left thumb and right pinky are independent of the other fingers.
// A hand first appearing with a folded thumb or pinky is not a key press.
export class ThumbAndPinky {
  values = [0, 0]
  down = [false, false]
  armed = [false, false]
  update(left, right, sensitivity) {
    const pressed = []
    const curls = [
      left ? thumbCurl(left) : null,
      right ? flexion(right)[0] : null,
    ]
    curls.forEach((curl, i) => {
      if (curl === null || !Number.isFinite(curl)) {
        this.values[i] = 0
        this.armed[i] = this.down[i] = false
        return
      }
      const threshold =
        curlThreshold(sensitivity, i === 1 ? 5 : 0) * (i === 1 ? 0.8 : 1)
      const value = (this.values[i] = this.values[i] * 0.28 + curl * 0.72)
      if (value < threshold * 0.6 && curl < threshold * 0.6) {
        this.armed[i] = true
        this.down[i] = false
      } else if (this.armed[i] && value >= threshold) {
        this.armed[i] = false
        this.down[i] = true
        pressed.push(i)
      }
    })
    return pressed
  }
}

// Both panels and the native input mask use Q W E R D F order. The four
// neighboring fingers are tracked from pinky to index for curl suppression.
export class CastKeys {
  fingers = new Fingers()
  outer = new ThumbAndPinky()
  get down() {
    return this.ordered('down')
  }
  get values() {
    return this.ordered('values')
  }
  ordered(field) {
    const [thumb, rightPinky] = this.outer[field]
    const [pinky, ring, middle, index] = this.fingers[field]
    return [thumb, index, middle, ring, pinky, rightPinky]
  }
  update(left, right, sensitivity, keepFingers = false) {
    const before = this.down
    if (left) this.fingers.update(flexion(left), sensitivity)
    else if (!keepFingers) this.fingers = new Fingers()
    this.outer.update(left, right, sensitivity)
    const pressed = []
    this.down.forEach((down, i) => {
      if (down && !before[i]) pressed.push(i)
    })
    return pressed
  }
}
export function handAim(
  index,
  gain,
  swap,
  center = [swap ? 0.73 : 0.27, 0.45],
) {
  const scale = 1 + (gain - 0.5) * 1.3
  return [
    clamp(0.5 + ((center[0] - index.x) * scale) / 0.41),
    clamp(0.5 + ((index.y - center[1]) * scale) / 0.58),
  ]
}

// Use metric landmarks so camera aspect ratio and hand position don't
// distort the pointing direction. Mirror X to match the preview.
function unit(v) {
  const length = norm(v)
  return length > 1e-6 ? v.map((x) => x / length) : null
}

export function indexDirection(world) {
  const ray = delta(world[8], world[5])
  const length =
    distance(world[5], world[6]) +
    distance(world[6], world[7]) +
    distance(world[7], world[8])
  if (norm(ray) < 0.88 * length) return null
  ray[0] *= -1
  return unit(ray)
}

class SteadyPose {
  center = null
  samples = []
  elapsed = 0

  get progress() {
    return clamp(this.elapsed / 850)
  }

  collect(point, dt) {
    if (!point) {
      this.samples = []
      this.elapsed = 0
      return
    }
    this.samples.push(point)
    this.elapsed += Math.min(100, dt)
    if (this.progress < 1 || this.samples.length < 6) return
    const median = medianPoint(this.samples)
    this.samples = []
    return median
  }
}

export class FingertipCenter extends SteadyPose {
  calibrate(tip, dt) {
    const first = this.samples[0]
    const steady =
      tip && (!first || Math.hypot(tip.x - first[0], tip.y - first[1]) <= 0.035)
    this.center = this.collect(steady ? [tip.x, tip.y] : null, dt) ?? null
  }
}

export class Laser extends SteadyPose {
  // Ignore curled fingers, missing frames and poses almost parallel
  // to the horizontal screen axis.
  calibrate(ray, dt) {
    const steady =
      ray &&
      Math.abs(ray[0]) <= 0.92 &&
      (!this.samples.length || dot(this.samples[0], ray) >= 0.98)
    const median = this.collect(steady ? ray : null, dt)
    if (!median) return
    const normal = unit(median)
    this.center = normal
    // Project the mirrored horizontal axis onto the plane normal to
    // the neutral ray. This also works with a raised forearm.
    const [x, y, z] = normal
    this.horizontal = unit([1 - x * x, -x * y, -x * z])
    this.vertical = unit([0, -z, y])
  }

  aim(ray, gain, aspect) {
    if (!this.center || !ray) return null
    const depth = dot(ray, this.center)
    if (depth < 0.25) return null
    // A 25 degree wrist rotation covers half the width at default gain.
    const scale =
      (0.35 + 1.3 * gain) / (2 * Math.tan((25 * Math.PI) / 180) * depth)
    return [
      clamp(0.5 + scale * dot(ray, this.horizontal)),
      clamp(0.5 + scale * aspect * dot(ray, this.vertical)),
    ]
  }
}

export function smoothPoint(prev, next, amount, dt) {
  if (!prev) return next
  const a = 1 - Math.exp(-dt / Math.max(1, amount ** 1.7 * 210))
  return next.map((x, i) => prev[i] + (x - prev[i]) * a)
}
// Input is the raw, unmirrored browser camera frame. The model's handedness
// convention uses the unmirrored image. Resolve duplicate labels by screen side.
export function hands(result, swap) {
  const entries = result.landmarks.map((lm, i) => ({
    lm,
    world: result.worldLandmarks[i],
    side: result.handedness[i][0].categoryName === 'Right' ? 'right' : 'left',
  }))
  if (entries.length === 2 && entries[0].side === entries[1].side) {
    entries.sort((a, b) => b.lm[0].x - a.lm[0].x)
    entries[0].side = 'left'
    entries[1].side = 'right'
  }
  const left = entries.find((h) => h.side === 'left'),
    right = entries.find((h) => h.side === 'right')
  return swap ? { left: right, right: left } : { left, right }
}

// Project both irises onto the horizontal and vertical axes of their own
// eye, normalizing for distance to the camera and in-plane head rotation.
export function eyeFeatures(face, aspect) {
  if (!face?.[477]) return null
  function eye(a, b, iris, up, down) {
    const vec = (i, j) => [
      (face[i].x - face[j].x) * aspect,
      face[i].y - face[j].y,
    ]
    const axis = vec(b, a),
      vertical = [-axis[1], axis[0]],
      d = dot(axis, axis)
    if (d < 1e-6 || norm(vec(up, down)) < 0.115 * Math.sqrt(d)) return null
    const p = vec(iris, a)
    return [dot(p, axis) / d - 0.5, dot(p, vertical) / d]
  }
  const a = eye(33, 133, 468, 159, 145),
    b = eye(362, 263, 473, 386, 374)
  if (!a || !b) return null
  return a.map((v, i) => (v + b[i]) * 0.5)
}
export const medianPoint = (points) =>
  points[0].map((_, i) => {
    const v = points.map((p) => p[i]).sort((a, b) => a - b)
    return (v[Math.floor(v.length / 2)] + v[Math.floor((v.length - 1) / 2)]) / 2
  })
// Fit a regularized affine map from iris offsets to the arena, using the
// center of each fixation. Keep validation points out of the fit.
export function fitGaze(samples) {
  const n = samples.length
  const mean = (k) => samples.reduce((v, s) => v + s[k] / n, 0)
  const mx = mean(0),
    my = mean(1),
    tx = mean(2),
    ty = mean(3)
  const centered = samples.map(([x, y, u, v]) => [
    x - mx,
    y - my,
    u - tx,
    v - ty,
  ])
  const sum = (i, j) => centered.reduce((v, r) => v + r[i] * r[j], 0)
  const xx = sum(0, 0),
    xy = sum(0, 1),
    yy = sum(1, 1)
  if (xx < 0.000035 || yy < 0.000035 || xy ** 2 > 0.985 * xx * yy) return null
  // Scale regularization per axis. Vertical iris displacement is often
  // much smaller, so a shared penalty would compress the vertical range.
  const regX = xx * 1.012,
    regY = yy * 1.012
  const det = regX * regY - xy * xy
  const weights = [2, 3].map((k) => [
    (regY * sum(0, k) - xy * sum(1, k)) / det,
    (regX * sum(1, k) - xy * sum(0, k)) / det,
  ])
  return ([x, y]) =>
    weights.map((w, i) => clamp([tx, ty][i] + dot(w, [x - mx, y - my])))
}
