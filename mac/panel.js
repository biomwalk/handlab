import { HandLandmarker, FaceLandmarker } from '@mediapipe/tasks-vision'
import { TongueTracker, readMouth } from './mouth.js'
import { mountCurlControls } from '../curl.js'
import {
  CastKeys,
  Laser,
  FingertipCenter,
  indexDirection,
  handAim,
  smoothPoint,
} from '../tracking.js'
import { Thumb } from '../movement.js'
import { createTrackers } from './trackers.js'
import { Touchscreen, ShortReach } from './touchscreen.js'
const $ = (id) => document.getElementById(id)
const c = document.querySelector('canvas').getContext('2d')
const send = (type, data = {}) =>
  window.webkit.messageHandlers.handlab.postMessage({ type, ...data })
const level = (id) => Number($(id).value) / 100
const curls = mountCurlControls($('curls'), (values) =>
  send('curls', { values }),
)
window.restoreCurls = (values) => curls.restore(values)
$('resetCurls').onclick = () => curls.reset()
window.restoreSelect = (value) => {
  $('selectPinch').value = value
  $('selectValue').textContent = $('selectPinch').value
}
$('selectPinch').oninput = (event) => {
  $('selectValue').textContent = event.target.value
  send('selectPinch', { value: event.target.valueAsNumber })
}
const keycaps = [...document.querySelectorAll('kbd')]
const bytes = (str) => Uint8Array.from(atob(str), (v) => v.charCodeAt(0))
const url = (str, type) => URL.createObjectURL(new Blob([bytes(str)], { type }))
let detectHands,
  running = false,
  armed = false,
  calibration,
  touch,
  thumb,
  casts,
  aim,
  frozen,
  last = 0,
  frames = 0,
  start = 0,
  aspect = 16 / 9,
  cameraAspect = 16 / 9
const crop = document.createElement('canvas')
crop.width = 40
crop.height = 24
const mouthContext = crop.getContext('2d', { willReadFrequently: true })
let makeFace,
  faceModel,
  mouth,
  setupAfterStop = false,
  mouthError = '',
  detections = 0,
  nextFace = 0
function stopMouth(message = '') {
  setupAfterStop = false
  mouthError = message
  mouth = null
  faceModel?.close()
  faceModel = null
  crop.width = 40
  $('bKey').classList.remove('on')
  $('mouthProgress').hidden = true
  $('tongue').textContent = 'Set up B'
  $('mouthStatus').textContent = message || 'Tongue tracking off'
}
async function toggleMouth() {
  if (mouth) return stopMouth()
  if (!running) return
  if (armed) {
    setupAfterStop = true
    $('tongue').disabled = true
    return send('stop')
  }
  mouthError = ''
  const session = (mouth = new TongueTracker())
  $('arm').disabled = true
  $('tongue').textContent = 'Turn B off'
  $('mouthStatus').textContent = 'Loading local mouth tracker…'
  try {
    const model = await makeFace()
    if (session !== mouth) return model.close()
    faceModel = model
    nextFace = 0
  } catch {
    if (session === mouth) stopMouth('Mouth tracker unavailable. Try again.')
  }
}
$('tongue').onclick = toggleMouth
function trackMouth(image, now) {
  if (!faceModel || now < nextFace) return
  // Sample independently of the hand rate, without opening another camera.
  nextFace = now + 80
  try {
    const face = faceModel.detectForVideo(image, now).faceLandmarks[0]
    const previous = mouth.active
    const message = mouth.update(readMouth(mouthContext, image, face), now)
    if (!previous && mouth.active) detections++
    $('mouthProgress').hidden = mouth.trained
    $('mouthProgress').value = mouth.progress
    if ($('mouthStatus').textContent !== message)
      $('mouthStatus').textContent = message
  } catch {
    stopMouth('Mouth tracking stopped. Try again.')
  }
}
function adjustReach() {
  if (!(touch instanceof ShortReach)) return
  const width = Number($('reach').value)
  $('rangeValue').textContent = width.toFixed(1) + ' in'
  touch.setRange(width, cameraAspect, aspect)
}
function reset(recenter = false) {
  mouth?.reset()
  casts = new CastKeys()
  touch = null
  if ($('mode').value === 'Touchscreen')
    touch = $('method').value === 'short' ? new ShortReach() : new Touchscreen()
  if (touch) touch.started = recenter
  calibration =
    $('mode').value === 'Laser'
      ? new Laser()
      : recenter && !touch
        ? new FingertipCenter()
        : null
  thumb = new Thumb()
  frozen = aim = null
  last = frames = 0
  start = performance.now()
  $('fps').textContent = ''
  keycaps.forEach((k) => k.classList.remove('on'))
}
function dot(x, y, r, color) {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fillStyle = color
  c.fill()
}
function drawTouch(tip) {
  const mint = '#62edc6'
  const short = touch instanceof ShortReach
  const captures = short && !touch.map ? touch.endpoints : touch.corners
  const points = captures.map(([x, y]) => [960 * x, 540 * y])
  c.save()
  c.lineWidth = 3
  c.strokeStyle = mint
  c.beginPath()
  for (const p of points) c.lineTo(...p)
  if (touch.map) {
    c.closePath()
    c.fillStyle = '#62edc615'
    c.fill()
  }
  c.stroke()
  for (const p of points) dot(...p, 7, mint)
  if (!touch.map && touch.started) {
    // The dots indicate which screen corner is being set. The user
    // chooses the corresponding fingertip position anywhere in the frame.
    const targets = short
      ? [
          [432, 44],
          [528, 44],
        ]
      : [
          [36, 36],
          [924, 36],
          [924, 504],
          [36, 504],
        ]
    c.textAlign = 'center'
    c.font = 'bold 20px -apple-system'
    targets.forEach(([x, y], i) => {
      const current = i === points.length
      dot(x, y, 21, current ? mint : '#101419cc')
      c.fillStyle = current ? '#0d2529' : i < points.length ? mint : '#dae1ef'
      c.fillText(i < points.length ? '✓' : String(i + 1), x, y + 7)
    })
    if (tip) {
      const x = (1 - tip.x) * 960,
        y = tip.y * 540
      c.beginPath()
      c.arc(x, y, 26, 0, Math.PI * 2)
      c.strokeStyle = '#141828bb'
      c.lineWidth = 7
      c.stroke()
      c.beginPath()
      c.arc(x, y, 26, -Math.PI / 2, touch.progress * 2 * Math.PI - Math.PI / 2)
      c.strokeStyle = mint
      c.lineWidth = 5
      c.stroke()
    }
  }
  c.restore()
}
function display(message) {
  c.fillStyle = '#111720'
  c.fillRect(0, 0, 960, 540)
  c.font = '500 26px -apple-system'
  c.fillStyle = '#b5c0d3'
  c.textAlign = 'center'
  c.fillText(message, 480, 270)
}
function skeleton(hand, color) {
  if (!hand) return
  const pts = hand.lm.map((p) => [(1 - p.x) * 960, p.y * 540])
  c.strokeStyle = color
  c.lineWidth = 3
  for (const chain of [
    [0, 1, 2, 3, 4],
    [0, 5, 6, 7, 8],
    [5, 9, 10, 11, 12],
    [9, 13, 14, 15, 16],
    [13, 17, 18, 19, 20],
    [17, 0],
  ]) {
    c.beginPath()
    for (const i of chain) c.lineTo(...pts[i])
    c.stroke()
  }
  pts.forEach((p) => dot(...p, 5, color))
}
window.receiveFrame = async (data, id, testMouth = false) => {
  try {
    const image = new Image()
    image.src = 'data:image/jpeg;base64,' + data
    await image.decode()
    if (!running) return send('frame', { id, mask: 0 })
    if (testMouth) await toggleMouth()
    const now = performance.now()
    cameraAspect = image.naturalWidth / image.naturalHeight
    const dt = Math.max(1, Math.min(100, now - last))
    last = now
    const mouse = $('mode').value === 'Mouse'
    const { left, right } = detectHands(image, now, mouse)
    trackMouth(image, now)
    c.save()
    c.translate(960, 0)
    c.scale(-1, 1)
    c.drawImage(image, 0, 0, 960, 540)
    c.restore()
    c.fillStyle = '#12152466'
    c.fillRect(0, 0, 960, 540)
    skeleton(left, '#62edc6')
    skeleton(right, '#bf9aff')
    casts.update(left?.world, right?.world, curls.sensitivity)
    thumb.update(right?.world, level('selectPinch'))
    let next = null
    const laser = calibration instanceof Laser
    const ray =
      right && (laser || (calibration && !calibration.center))
        ? indexDirection(right.world)
        : null
    if (calibration && !calibration.center) {
      const open = ray && thumb.ready && !thumb.freeze
      calibration.calibrate(open ? (laser ? ray : right.lm[8]) : null, dt)
    }
    if (touch && !touch.map) {
      const open =
        right && thumb.ready && !thumb.freeze && indexDirection(right.world)
      touch.calibrate(open ? right.lm[8] : null, dt)
      if (touch.map) adjustReach()
    }
    const centering = touch ? !touch.map : calibration && !calibration.center
    if (touch) next = touch.aim(right?.lm[8])
    else if (laser) next = calibration.aim(ray, level('gain'), aspect)
    else if (right && !centering)
      next = handAim(right.lm[8], level('gain'), false, calibration?.center)
    if (!thumb.freeze) frozen = null
    else if (!frozen) frozen = aim
    aim = smoothPoint(
      aim && next ? aim : null,
      frozen || next,
      level('smooth'),
      dt,
    )
    if (touch && aim && next && !frozen) {
      // Smoothing must not leave the pointer hovering just inside an edge.
      for (const i of [0, 1])
        if (next[i] === 0 || next[i] === 1) aim[i] = next[i]
    }
    const states = [
      ...casts.down,
      thumb.active === 'move',
      thumb.active === 'shoot',
      !!mouth?.active,
    ]
    let mask = 0
    states.forEach((down, i) => {
      keycaps[i].classList.toggle('on', down)
      if (down) mask |= 1 << i
    })
    if (touch) drawTouch(right?.lm[8])
    if (aim) {
      const x = aim[0] * 960,
        y = aim[1] * 540
      c.strokeStyle = '#d7b6ff'
      c.lineWidth = 3
      c.beginPath()
      c.moveTo((1 - right.lm[8].x) * 960, right.lm[8].y * 540)
      c.lineTo(x, y)
      c.stroke()
      c.beginPath()
      c.arc(x, y, 20, 0, 2 * Math.PI)
      c.stroke()
      dot(x, y, 4, 'white')
    } else if (!touch && centering && (right || !left)) {
      dot(480, 270, 27, '#302d46')
      dot(480, 270, 7, 'white')
      c.beginPath()
      c.arc(
        480,
        270,
        25,
        -Math.PI / 2,
        calibration.progress * 2 * Math.PI - Math.PI / 2,
      )
      c.strokeStyle = '#65efc6'
      c.lineWidth = 5
      c.stroke()
    }
    let status
    if (touch && (centering || right)) {
      status = touch.prompt
    } else if (mouse) {
      status = left
        ? 'One hand tracked. Cast with QWER and D. Aim with your mouse.'
        : 'Show just your casting hand with your fingers open.'
    } else if (left && !right) {
      status = 'Left hand ready. Cast at the cursor or use your mouse to aim.'
    } else if (centering) {
      status = laser
        ? 'Point at center with thumb apart. Hold steady.'
        : 'Hold your right index still at your new center, thumb apart.'
    } else if (!aim) {
      status = left
        ? 'Left hand ready. Extend your right index to aim.'
        : 'Show your left hand to cast or your right index to aim.'
    } else {
      status = left
        ? 'Tracking both hands.'
        : 'Aiming ready. Show your left hand for QWER and D.'
    }
    $('status').textContent = status
    frames++
    if (now - start > 1000) {
      $('fps').textContent =
        Math.round((1000 * frames) / (now - start)) + ' FPS'
      start = now
      frames = 0
    }
    send('frame', {
      id,
      mask,
      aim,
      touchscreen: !!touch,
      ready: !centering,
      left: !!left,
      seen: !!right,
      mouth: !!mouth?.available,
      ...(testMouth && { sample: mouth?.last === now }),
    })
  } catch (e) {
    send('error', { detail: String(e) })
  }
}
window.panelState = (state) => {
  if (state.camera !== running) {
    running = state.camera
    reset()
    if (!running) {
      stopMouth()
      display('Camera off')
      $('status').textContent = 'Preview only until armed.'
      $('fps').textContent = ''
    }
  }
  if (state.aspect > 0 && aspect !== state.aspect) {
    aspect = state.aspect
    adjustReach()
  }
  if (armed !== state.armed) mouth?.reset()
  armed = state.armed
  if (setupAfterStop && !armed) {
    setupAfterStop = false
    toggleMouth()
  }
  $('tongue').disabled = !running || setupAfterStop
  if (!mouth) {
    $('tongue').textContent =
      armed && running ? 'Disarm & set up B' : 'Set up B'
    $('mouthStatus').textContent =
      mouthError ||
      (running
        ? 'Tongue tracking off · Learn three poses for Recall.'
        : 'Tongue tracking off · Start the camera to set up B.')
  }
  $('bCounts').hidden = !mouth && !detections
  $('bCounts').textContent =
    'This session · Tongue gestures detected ' +
    detections +
    ' · B presses sent ' +
    state.recalls
  $('badge').textContent = state.live
    ? 'Live'
    : armed
      ? 'Armed · Paused'
      : 'Disarmed'
  $('badge').classList.toggle('on', armed)
  $('arm').textContent = armed ? 'Disarm' : 'Arm for practice'
  $('arm').classList.toggle('active', armed)
  $('arm').disabled = !armed && (!state.canArm || (mouth && !mouth.trained))
  $('permissions').textContent = state.trusted
    ? 'Accessibility allowed'
    : 'Allow Accessibility'
  $('permissions').disabled = state.trusted
  $('game').textContent = state.game
    ? (state.visible ? 'Match window visible' : 'Match process detected') +
      ' · ' +
      state.posted +
      ' cursor events sent'
    : 'Waiting for a League match.'
  $('hint').textContent = state.hint
  $('camera').textContent = running ? 'Stop camera' : 'Start camera'
  $('camera').disabled = !detectHands
  $('camera').classList.toggle('active', running)
  const mouse = $('mode').value === 'Mouse'
  const short = touch instanceof ShortReach
  $('shortHelp').hidden = !short || !!touch?.map
  $('cornerHelp').hidden = short || !!touch?.map
  $('rangeRow').hidden = !short
  $('gainRow').hidden = short
  $('ruler').hidden = !short || !state.inchPoints || !!touch.map
  if (!$('ruler').hidden)
    $('ruler').style.width =
      state.inchPoints * ShortReach.referenceInches + 'px'
  $('mouseHelp').hidden = !mouse
  $('touchHelp').hidden = !touch
  $('gestureHelp').hidden = mouse
  $('center').textContent = touch
    ? touch.map
      ? 'Recalibrate'
      : touch.started
        ? 'Restart calibration'
        : 'Calibrate'
    : 'Recenter'
  if (
    touch &&
    running &&
    !touch.map &&
    state.trusted &&
    state.game &&
    !state.armed
  )
    $('hint').textContent = short
      ? touch.started
        ? 'Finish both holds to enable Arm for practice.'
        : 'Click Calibrate and complete both holds to enable Arm for practice.'
      : 'Set four corners at the same depth. Keep your fingertip within camera view.'
  if (running && mouth && !mouth.trained && !armed)
    $('hint').textContent = 'Finish tongue setup or turn B off before arming.'
  $('center').disabled = !running || mouse
  $('gain').disabled = mouse || !!touch
  $('smooth').disabled = mouse
  $('selectRow').hidden = mouse
}
$('arm').onclick = () => send(armed ? 'stop' : 'arm')
$('permissions').onclick = () => send('permissions')
$('camera').onclick = () => send(running ? 'close' : 'camera')
$('reach').oninput = adjustReach
$('method').onchange =
  $('mode').onchange =
  $('center').onclick =
    (event) => {
      reset(event.currentTarget === $('center'))
      send('reset')
    }
async function init() {
  display('Camera off')
  const [loader, wasm, task, faceTask] = window.assets
  window.assets = null
  const files = {
    wasmLoaderPath: url(loader, 'text/javascript'),
    wasmBinaryPath: url(wasm, 'application/wasm'),
  }
  makeFace = () =>
    FaceLandmarker.createFromOptions(files, {
      runningMode: 'VIDEO',
      numFaces: 1,
      baseOptions: { modelAssetBuffer: bytes(faceTask), delegate: 'CPU' },
    })
  detectHands = await createTrackers((numHands) =>
    HandLandmarker.createFromOptions(files, {
      runningMode: 'VIDEO',
      numHands,
      minHandDetectionConfidence: 0.55,
      minTrackingConfidence: 0.55,
      baseOptions: { modelAssetBuffer: bytes(task), delegate: 'CPU' },
    }),
  )
  reset()
  $('status').textContent = 'Preview only until armed.'
  send('ready')
}
init().catch((e) => {
  $('status').textContent = String(e)
  send('error', { detail: String(e) })
})
