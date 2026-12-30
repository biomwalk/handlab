import { drawPlayer } from './character.js'

const canvas = document.querySelector('canvas'),
  c = canvas.getContext('2d')
const mint = '#60edc3',
  iris = '#bc9bff'
const video = document.querySelector('video')
let w, h
export function dimensions() {
  return [w, h]
}
export function resize() {
  const dpr = Math.min(devicePixelRatio, 2)
  w = canvas.clientWidth
  h = canvas.clientHeight
  canvas.width = w * dpr
  canvas.height = h * dpr
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
}
function line(x, y, X, Y, color, width = 2) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(X, Y)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
function circle(x, y, r, color, width = 0, arc = 1) {
  c.beginPath()
  c.arc(x, y, r, -Math.PI / 2, (arc * 2 - 0.5) * Math.PI)
  if (width) {
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  } else {
    c.fillStyle = color
    c.fill()
  }
}
function project({ x, y }) {
  const scale = Math.min(w / video.videoWidth, h / video.videoHeight)
  return [
    w / 2 + (0.5 - x) * scale * video.videoWidth,
    h / 2 + (y - 0.5) * scale * video.videoHeight,
  ]
}
function hand(lm, color) {
  if (!lm) return
  const pts = lm.map(project)
  for (const chain of [
    [0, 1, 2, 3, 4],
    [0, 5, 6, 7, 8],
    [5, 9, 10, 11, 12],
    [9, 13, 14, 15, 16],
    [13, 17, 18, 19, 20],
    [17, 0],
  ]) {
    for (let i = 1; i < chain.length; i++)
      line(...pts[chain[i - 1]], ...pts[chain[i]], color)
  }
  pts.forEach((p, i) => {
    const r = i % 4 === 0 ? 5 : 3
    circle(...p, r + 1, '#10171ecc')
    circle(...p, r, color)
  })
}
function reticle([u, v]) {
  const x = u * w,
    y = v * h
  c.shadowBlur = 4
  c.shadowColor = '#000'
  circle(x, y, 14, iris, 2)
  for (let a of [-1, 1]) {
    line(x + 9 * a, y, x + 21 * a, y, 'white')
    line(x, y + 9 * a, x, y + 21 * a, 'white')
  }
  circle(x, y, 2.6, 'white')
  c.shadowBlur = 0
}
function target([u, v], r, aligned) {
  const x = u * w,
    y = v * h
  c.shadowBlur = 18
  c.shadowColor = aligned ? mint : '#fa584f88'
  circle(x, y, r, aligned ? '#159e80' : '#ff6758')
  if (aligned) circle(x, y, r + 5, mint, 3)
  c.shadowBlur = 0
  circle(x, y, r, aligned ? mint : '#ffbcad', 2)
  circle(x, y, r * 0.63, '#fff4ea', r * 0.22)
  circle(x, y, r * 0.21, '#fff')
}
export function onTarget(s) {
  return (
    !!s.aim &&
    Math.hypot((s.aim[0] - s.target[0]) * w, (s.aim[1] - s.target[1]) * h) <=
      s.radius
  )
}

export function draw(s, now) {
  c.clearRect(0, 0, w, h)
  if (s.mode === 'idle' || s.mode === 'loading') return
  if (s.cal) {
    c.fillStyle = '#0e1119ec'
    c.fillRect(0, 0, w, h)
    const [x, y] = s.cal.point
    circle(x * w, y * h, 19, '#484555', 3)
    circle(x * w, y * h, 19, mint, 3, s.cal.progress)
    circle(x * w, y * h, 7, '#fff')
    return
  }
  if (s.bones) {
    hand(s.left?.lm, mint)
    hand(s.right?.lm, iris)
    if (s.right && s.player.pressedAt !== null) {
      const thumb = project(s.right.lm[4])
      const middle = project(s.right.lm[12])
      line(...thumb, ...middle, mint, 4)
      for (const pt of [thumb, middle]) circle(...pt, 9, mint, 2)
    }
    if (s.eye && s.face)
      for (const i of [468, 473]) circle(...project(s.face[i]), 4, iris, 2)
  }
  const laser = s.mode === 'live' && !s.mouseAim && s.laser
  if (laser && !laser.center) {
    circle(w / 2, h / 2, 34, '#0e1119cc')
    circle(w / 2, h / 2, 26, '#504864', 4)
    circle(w / 2, h / 2, 26, mint, 4, laser.progress)
    circle(w / 2, h / 2, 7, 'white')
    return
  }
  const aligned = laser && onTarget(s)
  if (laser && s.right && s.aim) {
    const start = project(s.right.lm[8])
    const x = s.aim[0] * w,
      y = s.aim[1] * h
    const color = aligned ? mint : iris
    c.shadowBlur = 10
    c.shadowColor = color
    line(...start, x, y, color, 3)
    line(...start, x, y, '#fff', 1)
    c.shadowBlur = 0
  }
  const casting = s.effects.some((effect) => now - effect.time < 180)
  const overlap =
    Math.hypot(
      (s.target[0] - s.player.position[0]) * w,
      (s.target[1] - s.player.position[1]) * h,
    ) <
    s.radius + 22
  if (overlap) c.globalAlpha = 0.58
  target(s.target, s.radius, aligned)
  c.globalAlpha = 1
  drawPlayer(c, s.player, w, h, now, casting)
  for (const { point, origin, time, hit, key } of s.effects) {
    const t = (now - time) / 450,
      x = point[0] * w,
      y = point[1] * h
    if (t < 0.46) {
      c.globalAlpha = Math.max(0, 1 - t / 0.46)
      const color =
        {
          Q: '#76fff1',
          W: '#a39aff',
          E: '#ffe091',
          R: '#ff93cb',
          D: '#ffe256',
          F: '#ff7428',
        }[key] || iris
      c.shadowBlur = 12
      c.shadowColor = color
      line(origin[0] * w, origin[1] * h, x, y, color, 5)
      line(origin[0] * w, origin[1] * h, x, y, '#fff', 1.5)
      c.shadowBlur = 0
    }
    c.globalAlpha = Math.max(0, 1 - t)
    circle(x, y, 12 + t * 46, hit ? mint : '#fff', 3)
    c.fillStyle = hit ? mint : '#fff'
    c.textAlign = 'center'
    c.font = 'bold 16px DM'
    c.fillText(key + (hit ? ' +1' : ''), x, y - 22 - t * 35)
    c.globalAlpha = 1
  }
  if (s.aim) reticle(s.aim)
}
