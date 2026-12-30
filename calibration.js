import { medianPoint, fitGaze, clamp } from './tracking.js'
const train = [
  [0.5, 0.5],
  [0.12, 0.18],
  [0.5, 0.18],
  [0.88, 0.18],
  [0.88, 0.5],
  [0.88, 0.81],
  [0.5, 0.81],
  [0.12, 0.81],
  [0.12, 0.5],
]
const test = [
  [0.28, 0.31],
  [0.71, 0.68],
  [0.72, 0.32],
  [0.29, 0.69],
]
const points = [...train, ...test]
export class Calibration {
  samples = []
  errors = []
  frame = []
  elapsed = 0
  index = 0
  progress = 0
  get point() {
    return points[this.index]
  }
  get prompt() {
    if (this.index < 9)
      return 'Keep still and look at the dot · ' + (this.index + 1) + ' / 9'
    return 'Precision check · ' + (this.index - 8) + ' / 4'
  }
  tick(feature, dt, [w, h]) {
    if (!feature) return
    this.elapsed += Math.min(100, dt)
    const settle = this.index === 0 ? 1350 : 500
    if (this.elapsed > settle) this.frame.push(feature)
    this.progress = clamp((this.elapsed - settle) / 780)
    if (this.progress < 1 || this.frame.length < 6) return
    const p = medianPoint(this.frame)
    if (this.index < 9) {
      this.samples.push([...p, ...this.point])
      if (this.index === 8) {
        this.map = fitGaze(this.samples)
        if (!this.map)
          return {
            error:
              'Too little eye movement detected. Follow the dots with your eyes and try again.',
          }
      }
    } else {
      const [x, y] = this.map(p)
      this.errors.push(
        Math.round(
          Math.hypot((x - this.point[0]) * w, (y - this.point[1]) * h),
        ),
      )
    }
    this.elapsed = 0
    this.frame = []
    this.progress = 0
    this.index++
    if (this.index === points.length)
      return { map: this.map, errors: this.errors }
  }
}
