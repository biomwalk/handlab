import './style.css'
import { mountCurlControls } from './curl.js'
import {
  createIcons,
  CircleHelp,
  Settings2,
  Play,
  Video,
  VideoOff,
  Activity,
  Maximize,
  Minimize,
  Zap,
  Target,
  Crosshair,
  RotateCcw,
  Hand,
  Scan,
  Navigation,
  Pointer,
  Eye,
  ShieldCheck,
  X,
  Square,
} from 'lucide'
import { guide } from './guide.js'
import {
  CastKeys,
  hands,
  pinchRatio,
  handAim,
  indexDirection,
  Laser,
  smoothPoint,
  eyeFeatures,
  clamp,
} from './tracking.js'
import { Player, Thumb } from './movement.js'
import { Calibration } from './calibration.js'
import { draw, resize, dimensions, onTarget } from './render.js'

const $ = (id) => document.getElementById(id)
const video = document.querySelector('video'),
  stage = $('stage')
const icons = {
  CircleHelp,
  Settings2,
  Play,
  Video,
  VideoOff,
  Activity,
  Maximize,
  Minimize,
  Zap,
  Target,
  Crosshair,
  RotateCcw,
  Hand,
  Scan,
  Navigation,
  Pointer,
  Eye,
  ShieldCheck,
  X,
  Square,
}
const refreshIcons = () => createIcons({ icons })
const keys = 'QWERDF'
$('guide').innerHTML = guide
$('guide').firstChild.style.strokeWidth = '1'
document.querySelector('.keys').innerHTML = ['Thumb', 'Index', 'Middle', 'Ring']
  .map(
    (name, i) =>
      '<div class="key"><b>' +
      keys[i] +
      '</b>' +
      name +
      '<small hidden></small></div>',
  )
  .join('')
document.querySelector('.spells').innerHTML = ['Left pinky', 'Right pinky']
  .map(
    (label, i) =>
      '<div class="key"><b>' +
      keys[4 + i] +
      '</b>' +
      label +
      '<small hidden></small></div>',
  )
  .join('')
const caps = [...document.querySelectorAll('.key')]
const counters = caps.map((el) => el.querySelector('small'))
const sliders = [...document.querySelectorAll('input[type=range]')]
const curls = mountCurlControls($('curls'), (values) => {
  try {
    localStorage.setItem('curlLevels', JSON.stringify(values))
  } catch {}
})
try {
  curls.restore(JSON.parse(localStorage.getItem('curlLevels')))
} catch {}
const checks = [...document.querySelectorAll('input[type=checkbox]')]
const value = (id) => Number($(id).value) / 100
const setText = (el, t) => {
  if (el.textContent !== t) el.textContent = t
}
const state = (id, label, on = false) => {
  setText($(id), label)
  $(id).classList.toggle('on', on)
}
const s = {
  mode: 'idle',
  eye: false,
  laser: new Laser(),
  player: new Player(),
  effects: [],
  target: [0.5, 0.5],
  aim: null,
  bones: true,
}
let detector,
  faceDetector,
  stream,
  run = 0,
  faceLoad,
  keyboard = new Set(),
  castKeys = new CastKeys()
let lastTime = 0,
  lastVideo = -1,
  lastDetection = 0,
  lastFrame = 0,
  thumb = new Thumb(),
  pointerId = null,
  frozen = null
const counts = Array(keys.length).fill(0)
let casts = 0,
  hits = 0,
  shots = 0,
  phase = 0,
  center = [0.5, 0.5],
  flash = Array(keys.length).fill(0),
  raf
let notice = '',
  expires = 0,
  fpsStart = 0,
  frames = 0,
  totalTime = 0,
  missingSince = 0
const active = () => s.mode === 'live' || s.mode === 'demo'
const modal = () => document.querySelector('dialog[open]')
const expanded = () => stage.classList.contains('large')
function message(text = '', duration = 0) {
  notice = text
  expires = duration ? performance.now() + duration : 0
  prompt(text)
}
function prompt(text) {
  setText($('prompt'), text)
  $('prompt').hidden = !text
}
function refresh() {
  for (const name of ['idle', 'live', 'demo', 'loading'])
    stage.classList.toggle(name, s.mode === name)
  stage.classList.toggle('show', $('feed').checked)
  s.bones = $('bones').checked
  const demo = s.mode === 'demo',
    cam = s.mode === 'live' || s.mode === 'loading'
  setText(
    $('status').lastChild,
    {
      idle: 'Camera off',
      loading: 'Connecting',
      live: 'Camera on',
      demo: 'Demo mode',
    }[s.mode],
  )
  $('camera').innerHTML = cam
    ? '<i data-lucide="video-off"></i>' +
      (s.mode === 'loading' ? 'Cancel' : 'Stop camera')
    : '<i data-lucide="video"></i>Start camera'
  $('camera').classList.toggle('stop', cam)
  $('demo').innerHTML = demo
    ? '<i data-lucide="square"></i>End demo'
    : '<i data-lucide="play"></i>Try demo'
  $('eyes').setAttribute('aria-pressed', s.eye)
  $('hand').setAttribute('aria-pressed', !s.eye && !s.laser)
  $('laser').setAttribute('aria-pressed', !!s.laser)
  $('laserControls').hidden = !s.laser || s.mode !== 'live'
  $('moveHint').hidden = demo
  $('moveStatus').hidden = true
  $('eyeControls').hidden = !s.eye
  $('calibrate').textContent = s.cal
    ? 'Cancel calibration'
    : s.map
      ? 'Recalibrate'
      : cam
        ? 'Calibrate eyes'
        : 'Start camera to calibrate'
  setText(
    $('fingerHint'),
    demo ? 'Press QWER, D or F to cast.' : 'Curl a finger to cast an ability.',
  )
  setText(
    $('aimHint'),
    demo
      ? 'Click to move or hold to steer. Use QWER or Space to shoot.'
      : s.eye
        ? 'Follow the dots to calibrate. Look at a target and curl a finger to shoot.'
        : s.laser
          ? s.laser.center
            ? 'Rotate your wrist to steer the beam. Touch thumb to index to shoot.'
            : 'Point your right index finger at the center. Hold still, then rotate your wrist to aim.'
          : 'Move your right index finger to aim. Pinch your thumb and index finger to shoot.',
  )
  if (!cam) {
    state('ls', demo ? 'Keyboard' : 'Idle', demo)
    state('rs', demo ? 'Mouse' : 'Idle', demo)
  }
  $('expand').innerHTML =
    '<i data-lucide="' + (expanded() ? 'minimize' : 'maximize') + '"></i>'
  $('expand').title = expanded() ? 'Exit expanded view' : 'Expand practice area'
  $('expand').setAttribute('aria-label', $('expand').title)
  $('leave').hidden = !expanded() || !active()
  refreshIcons()
}
function capsUpdate(now) {
  const { down, values } = castKeys
  caps.forEach((el, i) => {
    el.classList.toggle('down', keyboard.has(i) || down[i] || now < flash[i])
    el.style.setProperty('--level', Math.round(values[i] * 100) + '%')
  })
}
function stats() {
  counters.forEach((el, i) => {
    el.hidden = !casts && !active()
    setText(el, String(counts[i]))
  })
  setText($('casts'), String(casts))
  setText($('hits'), String(hits))
  setText($('accuracy'), shots ? Math.round((hits / shots) * 100) + '%' : '—')
  $('accuracy').title = hits + ' hits in ' + shots + ' shots'
}
function releaseControls() {
  thumb = new Thumb()
  pointerId = frozen = null
  s.player.release(true)
  $('moveStatus').hidden = true
}
function reset() {
  releaseControls()
  s.player = new Player()
  counts.fill(0)
  casts = hits = shots = phase = 0
  s.effects = []
  center = [0.5, 0.5]
  s.target = [...center]
  stats()
}
function fire(i) {
  if (!active() || s.cal || modal() || document.hidden) return
  const now = performance.now()
  if (i !== undefined) {
    counts[i]++
    casts++
    flash[i] = now + 145
  }
  if (s.aim && keys[i] === 'D') {
    const [width, height] = dimensions()
    const origin = [...s.player.position]
    const dx = (s.aim[0] - origin[0]) * width
    const dy = (s.aim[1] - origin[1]) * height
    const fraction = Math.min(1, 150 / Math.max(1, Math.hypot(dx, dy)))
    s.player.position = [
      clamp(origin[0] + (dx * fraction) / width, 25 / width, 1 - 25 / width),
      clamp(origin[1] + (dy * fraction) / height, 30 / height, 1 - 22 / height),
    ]
    s.player.destination = null
    s.effects.push({
      origin,
      point: [...s.player.position],
      key: 'D',
      time: now,
      hit: false,
    })
  } else if (s.aim) {
    const hit = onTarget(s)
    shots++
    s.effects.push({
      origin: [...s.player.position],
      point: [...s.aim],
      key: keys[i] || '',
      time: now,
      hit,
    })
    if (hit) {
      hits++
      for (let j = 0; j < 10; j++) {
        center = [0.22 + Math.random() * 0.56, 0.3 + Math.random() * 0.4]
        if (Math.hypot(center[0] - s.target[0], center[1] - s.target[1]) > 0.25)
          break
      }
      phase = 0
      s.target = [...center]
    }
  }
  stats()
  capsUpdate(now)
}
function clearHands() {
  s.left = s.right = s.aim = s.face = frozen = null
  s.lastAim = null
  s.mouseAim = false
  if (s.laser && !s.laser.center) s.laser = new Laser()
  castKeys = new CastKeys()
  releaseControls()
  missingSince = 0
  keyboard.clear()
  flash.fill(0)
  capsUpdate(0)
}
function clearEyes() {
  s.map = s.cal = null
  $('error').textContent = ''
  s.aim = null
}
function stop() {
  run++
  cancelAnimationFrame(raf)
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  video.srcObject = null
  detector?.close()
  faceDetector?.close()
  detector = faceDetector = faceLoad = null
  lastVideo = -1
  lastDetection = lastFrame = 0
  frames = totalTime = 0
  clearHands()
  clearEyes()
  if (s.laser) s.laser = new Laser()
  message()
  s.mode = 'idle'
  stage.classList.remove('large')
  setText($('fps').lastChild, '– FPS')
  setText($('timing'), '')
  refresh()
  stats()
  draw(s, 0)
}
async function start() {
  stop()
  const token = run
  s.mode = 'loading'
  refresh()
  message('Allow camera access to start tracking.')
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Error('Camera unavailable')
    const source = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    })
    if (token !== run) {
      source.getTracks().forEach((t) => t.stop())
      return
    }
    stream = source
    source.getVideoTracks()[0].onended = () => {
      if (token === run) {
        stop()
        message('Camera disconnected. Reconnect it and start again.')
      }
    }
    video.srcObject = source
    await video.play()
    if (token !== run) return
    message('Loading hand tracking…')
    const model = await (await import('./vision.js')).loadHands()
    if (token !== run) {
      model.close()
      return
    }
    detector = model
    s.mode = 'live'
    reset()
    refresh()
    if (s.laser) message()
    else
      message(
        'Open your left hand to cast or point your right index to aim.',
        2400,
      )
    lastTime = fpsStart = performance.now()
    raf = requestAnimationFrame(loop)
    if (s.eye) beginCalibration()
  } catch (e) {
    if (token !== run) return
    const failed = !!stream
    stop()
    message(
      {
        NotAllowedError:
          'Camera access blocked. Allow camera access in browser and Mac privacy settings, then try again.',
        NotFoundError: 'No camera found. Connect a webcam or try the demo.',
        NotReadableError:
          'Camera unavailable. Close other camera apps and try again.',
      }[e.name] ||
        (failed
          ? 'Tracking could not start. Reload the page and try again.'
          : 'Camera unavailable. Open this page on localhost in Chrome.'),
    )
    console.error(e)
  }
}
async function beginCalibration() {
  if (s.mode === 'loading') return
  if (s.mode !== 'live') {
    s.eye = true
    await start()
    return
  }
  const token = run
  clearEyes()
  message('Loading eye tracking…')
  try {
    if (!faceDetector) {
      if (faceLoad) return
      faceLoad = (await import('./vision.js')).loadFace()
      const model = await faceLoad
      if (token !== run) {
        model.close()
        return
      }
      faceDetector = model
    }
    if (!s.eye) return
    clearHands()
    s.hasFeature = false
    s.cal = new Calibration()
    message()
    refresh()
  } catch (e) {
    if (token !== run) return
    faceLoad = null
    s.eye = false
    refresh()
    message('Eye tracking could not load. Right hand aiming is active.', 4500)
    console.error(e)
  }
}
function gaze(feature, dt) {
  const result = s.cal.tick(feature, dt, dimensions())
  if (!result) return
  s.cal = null
  if (result.error) message(result.error)
  else {
    s.map = result.map
    const avg = Math.round(result.errors.reduce((a, b) => a + b, 0) / 4)
    $('error').textContent = avg + ' px avg. error'
    $('error').title = 'Test offsets in pixels: ' + result.errors.join(', ')
    message('Test offsets · ' + result.errors.join(' / ') + ' px', 5000)
  }
  refresh()
}
function detect(now) {
  const dt = clamp(now - lastDetection, 1, 150)
  lastDetection = now
  const result = detector.detectForVideo(video, now)
  Object.assign(s, hands(result, $('swap').checked))
  let feature = null
  if (s.eye && faceDetector) {
    s.face = faceDetector.detectForVideo(video, now).faceLandmarks[0]
    feature = eyeFeatures(s.face, video.videoWidth / video.videoHeight)
  }
  state('ls', s.left ? 'Tracking' : 'Searching', !!s.left)
  const aiming = s.eye ? feature : s.right
  s.mouseAim = !s.eye && !s.right && !!s.left
  state(
    'rs',
    s.mouseAim
      ? 'Mouse'
      : aiming
        ? s.cal
          ? 'Calibrating'
          : 'Tracking'
        : 'Searching',
    !!aiming || s.mouseAim,
  )
  if (s.cal) {
    s.hasFeature = !!feature
    s.aim = null
    gaze(feature, dt)
    return
  }
  const ratio = s.right ? pinchRatio(s.right.world) : null
  let next = null
  if (s.eye) {
    if (feature && s.map) next = s.map(feature)
  } else if (s.laser) {
    const ray = s.right && indexDirection(s.right.world)
    if (!s.laser.center) {
      s.laser.calibrate(ratio > 0.62 ? ray : null, dt)
      if (s.laser.center) refresh()
    }
    const [width, height] = dimensions()
    next = s.laser.aim(ray, value('gain'), width / height)
    if (s.right && !s.laser.center) state('rs', 'Centering', true)
  } else if (s.right) {
    next = handAim(s.right.lm[8], value('gain'), $('swap').checked)
  }
  const action = thumb.update(s.right?.world)
  // Only the index pinch interferes with pointing. A middle pinch must
  // leave the beam free to steer while the other hand casts.
  if (!thumb.freeze || s.eye) frozen = null
  else if (!frozen) frozen = s.aim
  if (frozen) next = frozen
  s.aim = next ? smoothPoint(s.aim, next, value('smooth'), dt) : null
  if (s.mouseAim) s.aim = s.lastAim
  else if (!s.eye && s.aim) s.lastAim = s.aim
  if (s.laser?.center && s.right && !s.aim) state('rs', 'Point to aim')
  if (action === 'move') s.player.press(s.aim, now)
  if (s.player.pressedAt !== null && (!s.right || !s.aim)) {
    s.player.release(true)
  } else if (thumb.active !== 'move') s.player.release()
  if (action === 'shoot') fire()
  if (s.left) missingSince = 0
  else missingSince ||= now
  for (const i of castKeys.update(
    s.left?.world,
    s.right?.world,
    curls.sensitivity,
    now - missingSince <= 130,
  ))
    fire(i)
}
function loop(now) {
  if (!active()) return
  const dt = clamp(now - lastTime, 0, 100)
  lastTime = now
  if (!modal() && !document.hidden) {
    if (
      s.mode === 'live' &&
      video.readyState >= 2 &&
      video.currentTime !== lastVideo
    ) {
      lastVideo = video.currentTime
      const t = performance.now()
      try {
        detect(Math.max(lastDetection + 1, performance.now()))
      } catch (e) {
        stop()
        message('Tracking interrupted. Start the camera again.')
        console.error(e)
        return
      }
      totalTime += performance.now() - t
      frames++
      lastFrame = now
      if (now - fpsStart >= 1000) {
        setText(
          $('fps').lastChild,
          Math.round((frames * 1000) / (now - fpsStart)) + ' FPS',
        )
        setText(
          $('timing'),
          Math.round(totalTime / frames) + ' ms per tracking frame',
        )
        fpsStart = now
        frames = totalTime = 0
      }
    } else if (s.mode === 'live' && lastFrame && now - lastFrame > 650) {
      clearHands()
      lastFrame = 0
      setText($('fps').lastChild, '0 FPS')
      state('ls', 'Searching')
      state('rs', 'Searching')
    }
    if (expires && now > expires) message()
    const centering =
      s.mode === 'live' && s.laser && !s.laser.center && !s.mouseAim
    const hint = centering
      ? !s.right
        ? 'Show your right hand and point at the center dot.'
        : s.laser.progress
          ? 'Hold steady…'
          : 'Straighten your index finger and keep your thumb apart.'
      : s.cal
        ? !s.hasFeature
          ? 'Center your face and keep your eyes visible.'
          : s.cal.prompt
        : notice ||
          (s.mode === 'live'
            ? s.mouseAim && !s.aim
              ? 'Aim with the mouse and cast with your left hand.'
              : s.laser && !s.aim
                ? 'Point your right index finger to aim.'
                : s.eye && !s.map
                  ? 'Calibrate your eyes to aim.'
                  : !s.left && !s.right && !s.eye
                    ? 'Hold up both hands with palms facing the camera.'
                    : ''
            : '')
    prompt(hint)
    if (!s.cal && !centering) {
      s.player.advance(now, dt, s.aim, dimensions())
      phase += dt * 0.0027 * value('speed')
      s.target = [
        center[0] + 0.11 * Math.sin(phase),
        center[1] + 0.095 * Math.sin(phase * 1.42),
      ]
    }
    const held = s.player.pressedAt !== null
    $('moveStatus').hidden = !held && now >= s.player.flashUntil
    setText(
      $('moveStatus').lastElementChild,
      s.player.steering ? 'Left click held' : 'Left click',
    )
    s.radius = Math.min(value('size') * 58, dimensions()[1] * 0.15)
    s.effects = s.effects.filter((e) => now - e.time < 450)
    capsUpdate(now)
    draw(s, now)
  }
  raf = requestAnimationFrame(loop)
}

$('camera').onclick = () =>
  s.mode === 'live' || s.mode === 'loading' ? stop() : start()
$('demo').onclick = () => {
  const wasDemo = s.mode === 'demo'
  stop()
  if (wasDemo) return
  $('demo').blur()
  s.mode = 'demo'
  s.eye = false
  s.aim = [0.5, 0.5]
  reset()
  refresh()
  lastTime = performance.now()
  raf = requestAnimationFrame(loop)
}
$('leave').onclick = stop
$('reset').onclick = () => {
  reset()
  if (!s.cal) message('Session reset', 1100)
}
function chooseHandMode(laser) {
  if (s.mode === 'demo') stop()
  if (!s.eye && !!s.laser === laser) return
  s.eye = false
  s.laser = laser ? new Laser() : null
  frozen = null
  releaseControls()
  clearEyes()
  message()
  refresh()
}
$('hand').onclick = () => chooseHandMode(false)
$('laser').onclick = () => chooseHandMode(true)
function recenter() {
  if (!s.laser || s.mode !== 'live') return
  s.laser = new Laser()
  s.aim = frozen = null
  releaseControls()
  message()
  refresh()
}
$('recenter').onclick = recenter
$('eyes').onclick = () => {
  if (s.eye) return
  if (s.mode === 'demo') stop()
  s.eye = true
  s.laser = frozen = null
  releaseControls()
  s.aim = null
  refresh()
  if (s.mode === 'live') beginCalibration()
}
$('calibrate').onclick = () => {
  if (s.cal) {
    clearEyes()
    refresh()
  } else beginCalibration()
}
$('expand').onclick = () => {
  stage.classList.toggle('large')
  refresh()
  resize()
  draw(s, performance.now())
}
function showDialog(id) {
  releaseControls()
  $(id).showModal()
}
$('help').onclick = () => showDialog('info')
$('settings').onclick = () => showDialog('options')
document
  .querySelectorAll('.close')
  .forEach((b) => (b.onclick = () => b.closest('dialog').close()))
function settings() {
  for (const slider of sliders) {
    const text =
      slider.id === 'size'
        ? Math.round(value('size') * 58) * 2 + ' px'
        : slider.value + '%'
    slider.previousElementSibling.querySelector('output').textContent = text
    slider.style.setProperty(
      '--v',
      (100 * (slider.value - slider.min)) /
        (Number(slider.max || 100) - slider.min) +
        '%',
    )
  }
  stage.classList.toggle('show', $('feed').checked)
  s.bones = $('bones').checked
}
sliders.forEach((el) => (el.oninput = settings))
checks.forEach(
  (el) =>
    (el.onchange = () => {
      clearHands()
      if (el === $('swap')) recenter()
      settings()
    }),
)
$('defaults').onclick = () => {
  curls.reset()
  const swapped = $('swap').checked
  for (const el of sliders) el.value = el.defaultValue
  for (const el of checks) el.checked = el.defaultChecked
  clearHands()
  if (swapped) recenter()
  settings()
}
function point(event) {
  if (s.mode !== 'demo' && !(s.mode === 'live' && !s.eye && !s.right)) return
  const box = stage.getBoundingClientRect()
  const cursor = [
    clamp((event.clientX - box.left) / box.width),
    clamp((event.clientY - box.top) / box.height),
  ]
  if (s.mode === 'live') s.lastAim = cursor
  if (s.mode === 'demo' || s.mouseAim) s.aim = cursor
}
const screen = $('screen')
screen.onpointermove = (event) => {
  if (event.isPrimary) point(event)
}
screen.onpointerdown = (event) => {
  if (s.mode !== 'demo' || !event.isPrimary) return
  point(event)
  if (event.button === 0) {
    pointerId = event.pointerId
    screen.setPointerCapture(pointerId)
    s.player.press(s.aim, performance.now())
  } else if (event.button === 2) fire()
}
screen.oncontextmenu = (event) => {
  if (s.mode === 'demo') event.preventDefault()
}
screen.onpointerup = (event) => {
  if (pointerId !== event.pointerId) return
  pointerId = null
  s.player.release()
}
screen.onpointercancel = screen.onlostpointercapture = (event) => {
  if (pointerId === event.pointerId) releaseControls()
}
window.addEventListener('keydown', (e) => {
  if (modal() || e.repeat || e.metaKey || e.altKey || e.ctrlKey) return
  if (
    s.mode === 'demo' &&
    e.code === 'Space' &&
    !e.target.closest('input, button:focus-visible')
  ) {
    e.preventDefault()
    fire()
    return
  }
  if (e.code === 'KeyC') recenter()
  if (e.key === 'Escape') {
    if (expanded()) $('expand').click()
    else if (s.cal) $('calibrate').click()
    return
  }
  const i = keys.indexOf(e.key.toUpperCase())
  if (s.mode === 'demo' && i >= 0) {
    keyboard.add(i)
    fire(i)
  }
})
window.addEventListener('keyup', (e) =>
  keyboard.delete(keys.indexOf(e.key.toUpperCase())),
)
window.addEventListener('blur', () => {
  keyboard.clear()
  releaseControls()
})
window.addEventListener('pagehide', stop)
document.addEventListener('visibilitychange', () => {
  clearHands()
  fpsStart = performance.now()
  frames = totalTime = 0
})
new ResizeObserver(() => {
  resize()
  if ((s.cal || s.map) && s.mode === 'live') {
    const wasCalibrating = !!s.cal
    clearEyes()
    refresh()
    message('View changed. Recalibrate eyes for this size.', 3500)
    if (expanded() || wasCalibrating) beginCalibration()
  }
  draw(s, performance.now())
}).observe(stage)
resize()
settings()
refresh()
