// A small wandering mage, drawn at the current canvas pixel density.
const paths = new Map()
const ink = '#171430'
const mint = '#74ffdb'

export function drawPlayer(c, player, width, height, now, casting) {
  const [u, v] = player.position
  const x = u * width,
    y = v * height
  c.save()
  if (player.destination) {
    const [a, b] = player.destination
    const tx = a * width,
      ty = b * height
    c.save()
    c.setLineDash([3, 6])
    c.lineDashOffset = -now / 45
    c.strokeStyle = '#8cfce0cc'
    c.lineWidth = 2
    c.beginPath()
    c.moveTo(x, y + 12)
    c.lineTo(tx, ty)
    c.stroke()
    c.restore()
    c.beginPath()
    c.arc(tx, ty, 9 + 2 * Math.cos(now / 100), 0, Math.PI * 2)
    c.strokeStyle = mint
    c.lineWidth = 2
    c.stroke()
    c.fillStyle = mint
    c.beginPath()
    c.arc(tx, ty, 3, 0, Math.PI * 2)
    c.fill()
  }
  c.translate(x, y)
  const scale = Math.min(1.12, width / 500 + 0.14, height / 350 + 0.16)
  c.scale(player.facing * scale, scale)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  function fill(shape, color, border = ink, thickness = 1.8) {
    if (!paths.has(shape)) paths.set(shape, new Path2D(shape))
    const path = paths.get(shape)
    c.fillStyle = color
    c.fill(path)
    if (border) {
      c.lineWidth = thickness
      c.strokeStyle = border
      c.stroke(path)
    }
  }
  function oval(x, y, rx, ry, color) {
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    c.fill()
  }
  oval(0, 17, 22, 6, '#08061f85')
  c.lineWidth = 1.6
  c.strokeStyle = '#82ffddcc'
  c.stroke()
  const step = player.moving ? Math.sin(player.stride) : 0
  const bob = player.moving ? -2 * Math.abs(step) : Math.sin(now / 350) * 0.85
  for (const sign of [-1, 1]) {
    const stride = step * sign
    c.save()
    c.translate(sign * 5 + stride * 5, 15 + Math.min(0, stride * 4))
    fill('M-3 -6H3L5 -1Q6 3 3 3H-3Z', '#685fb2')
    c.restore()
  }
  c.translate(0, bob)
  // Trailing scarf and flared coat
  c.save()
  c.rotate(player.moving ? step * 0.15 : Math.sin(now / 280) * 0.06)
  fill('M-6 0Q-18 -6 -27 2L-20 3L-22 8L-6 4Z', '#f6a532')
  c.restore()
  fill('M-6 -4L-14 11Q-4 16 12 12L7 -4Z', '#6355c6')
  fill('M-1 0L-4 13L9 12L6 0Z', '#342b71', null)
  fill('M-13 9Q-4 14 10 10L12 12Q0 17 -14 12Z', '#c5b6ff', null)
  fill('M-9 -4Q1 3 11 -4L9 2Q0 7 -9 2Z', '#ffd166')
  // Oversized violet hood with luminous eyes
  fill(
    'M-16 -9Q-17 -17 -9 -23L-13 -28Q-1 -29 9 -22Q19 -15 15 -7Q13 1 0 0Q-14 0 -16 -9Z',
    '#8873ed',
  )
  fill(
    'M-13 -13Q-9 -24 5 -22Q-2 -26 -9 -26L-6 -23Q-13 -19 -13 -13Z',
    '#d8ceff',
    null,
  )
  fill(
    'M-9 -11Q-5 -20 7 -18Q16 -16 14 -8Q13 -2 2 -2Q-11 -2 -9 -11Z',
    '#13162e',
    '#c1affe',
    1.4,
  )
  c.shadowColor = mint
  c.shadowBlur = 5
  for (const dx of [-2, 8]) oval(dx, -10, 1.85, 3.4, mint)
  c.shadowBlur = 0
  // Wand tilts forward as a cast leaves the character.
  c.save()
  c.translate(13, 5)
  c.rotate(casting ? 1.04 : 0.22 + step * 0.15)
  fill('M-1 -12H1L1.6 10H-1.6Z', '#ffcd7e')
  fill('M-6 -13L0 -21L6 -13L0 -7Z', '#36c7af')
  fill('M0 -19V-10L-4 -13Z', mint, null)
  if (casting) {
    c.shadowColor = mint
    c.shadowBlur = 14
    oval(0, -14, 5, 5, '#fff')
  }
  c.restore()
  oval(13, 5, 4.3, 4.3, ink)
  oval(13, 5, 2.8, 2.8, '#c4a4ff')
  c.restore()
}
