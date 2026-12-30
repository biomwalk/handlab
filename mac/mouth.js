// Use the same camera frame as the hands. Align a small region below the
// upper lip with the eye line so opening the jaw doesn't rescale the tongue.
export function readMouth(ctx, image, face) {
  if (!face) return null
  const { naturalWidth: w, naturalHeight: h } = image
  const dx = (face[263].x - face[33].x) * w
  const dy = (face[263].y - face[33].y) * h
  const span = Math.hypot(dx, dy)
  const x = face[0].x * w,
    y = face[0].y * h
  if (!(
    span >= 43 &&
    dx > span * 0.9 &&
    Math.abs(face[263].z - face[33].z) * w < span * 0.5 &&
    x > span * 0.55 &&
    x < w - span * 0.55 &&
    y > span * 0.2 &&
    y < h - span * 0.6
  ))
    return null
  const scale = 50 / span ** 2
  ctx.setTransform(dx * scale, -dy * scale, dy * scale, dx * scale, 20, 0)
  ctx.drawImage(image, -x, -y)
  return mouthFeatures(ctx.getImageData(0, 0, 40, 24).data)
}

// Compare redness and brightness to the sides of the mouth. Keep only
// coarse averages, including the area a tongue covers below the lower lip.
export function mouthFeatures(pixels) {
  const cells = []
  for (let y = 0; y < 24; y += 4) {
    for (let x = 0; x < 40; x += 4) {
      let r = 0,
        g = 0,
        b = 0
      for (let i = y; i < y + 4; i++) {
        for (let j = x; j < x + 4; j++) {
          const p = 4 * (i * 40 + j)
          r += pixels[p]
          g += pixels[p + 1]
          b += pixels[p + 2]
        }
      }
      cells.push([r, g, b])
    }
  }
  const sides = cells.filter((_, i) => i % 10 === 0 || i % 10 === 9)
  const mean = (i) => sides.reduce((s, cell) => s + cell[i], 0) / sides.length
  const red = (r, g, b) => (r - g + 0.35 * (b - g)) / (r + g + b + 320)
  const skin = red(mean(0), mean(1), mean(2))
  const light = mean(0) + mean(1) + mean(2)
  if (light < 1200 || light > 11520) return null
  return cells
    .filter((_, i) => i % 10 >= 2 && i % 10 <= 7)
    .flatMap(([r, g, b]) => [
      10 * (red(r, g, b) - skin),
      (r + g + b) / light - 1,
    ])
}

function distance(a, b) {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2
  return Math.sqrt(sum / a.length)
}

// Require an actual patch of tongue-like colour beyond the resting lips.
// Darkness in an open mouth, jaw movement or a smile alone is insufficient.
function extension(sample, rest) {
  let best = 0
  for (let row = 2; row < 5; row++) {
    for (let col = 1; col <= 3; col++) {
      const i = 2 * (6 * row + col)
      let sum = 0
      for (const j of [i, i + 2, i + 12, i + 14])
        sum += Math.min(sample[j], sample[j] - rest[j])
      best = Math.max(best, sum / 4)
    }
  }
  return best
}

const instructions = [
  'Close your lips and face the camera.',
  'Open your mouth. Keep your tongue inside.',
  'Stick your tongue out over your lower lip.',
]

export class TongueTracker {
  constructor() {
    this.poses = []
    this.reset()
  }
  reset() {
    this.retry = null
    this.samples = []
    this.since = this.last = this.neutral = this.out = null
    this.available = this.active = false
  }
  get trained() {
    return this.poses.length === 3
  }
  get progress() {
    if (this.trained) return 1
    return this.since === null
      ? 0
      : Math.min(1, (this.last - this.since) / 1950)
  }
  repeat(message) {
    this.retry = message
    return message
  }

  update(sample, now) {
    // Fresh observations only. Never carry a held pose across camera loss.
    if (
      !sample ||
      (this.last !== null && (now - this.last > 300 || now <= this.last))
    )
      this.reset()
    if (!sample) return 'Face the camera in good light.'
    this.last = now
    if (!this.trained) return this.learn(sample, now)

    const [rest, open, tongue] = this.poses
    const dRest = distance(sample, rest)
    const dOpen = distance(sample, open)
    const dOut = distance(sample, tongue)
    const signal = extension(sample, rest) / this.strength
    const match =
      dOut < this.radius &&
      dOut < 0.84 * Math.min(dRest, dOpen) &&
      signal > 0.48
    const relaxed = dRest < Math.min(dOut * 0.8, dOpen) && signal < 0.45
    if (relaxed) {
      this.neutral ??= now
      if (now - this.neutral >= 180) {
        this.active = false
        this.available = true
      }
    } else this.neutral = null
    if (!this.available) return 'Close your lips to ready B.'
    if (match) {
      this.out ??= now
      if (now - this.out >= 130) this.active = true
    } else this.out = null
    if (this.active) return 'Tongue detected. Close your lips to reset.'
    return match ? 'Hold briefly…' : 'Ready · Stick your tongue out for B.'
  }

  learn(sample, now) {
    const step = this.poses.length
    this.since ??= now
    const elapsed = now - this.since
    // Give time to read the new prompt and change expressions.
    if (elapsed >= 1300) this.samples.push(sample)
    if (elapsed < 1950 || this.samples.length < 4)
      return step + 1 + '/3 · ' + (this.retry || instructions[step])
    const pose = sample.map((_, i) => {
      const values = this.samples.map((s) => s[i]).sort((a, b) => a - b)
      return values[Math.floor(values.length / 2)]
    })
    const noise = Math.max(...this.samples.map((s) => distance(s, pose)))
    this.reset()
    if (noise > 0.15) return this.repeat('Hold still. ' + instructions[step])
    if (step === 1 && distance(pose, this.poses[0]) < 0.085)
      return this.repeat('Open wider. Keep your tongue inside.')
    if (step === 2) {
      this.strength = extension(pose, this.poses[0])
      const separation = Math.min(...this.poses.map((p) => distance(pose, p)))
      if (this.strength < 0.12 || separation < Math.max(0.095, noise * 1.5))
        return this.repeat('Extend your tongue farther in good light.')
      this.radius = Math.min(0.25, Math.max(0.11, separation * 0.8))
    }
    this.poses.push(pose)
    return this.trained
      ? 'Close your lips to ready B.'
      : step + 2 + '/3 · ' + instructions[step + 1]
  }
}
