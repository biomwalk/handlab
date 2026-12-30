// Run against a local Vite dev server. Chromium never needs camera access.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 1280
      canvas.height = 720
      const ctx = canvas.getContext('2d')
      const paint = () => {
        ctx.fillRect(0, 0, 1280, 720)
        requestAnimationFrame(paint)
      }
      paint()
      return (window.stream = canvas.captureStream(30))
    }
  })
  await page.route('**/vision.js*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
export async function loadHands(){return {
 close(){},
 detectForVideo(){
   const hand=Array.from({length:21},()=>({x:0,y:0,z:0}))
   for(const m of [17,13,9,5]){
     for(let j=0;j<=3;j++)hand[m+j].y=-1-j
   }
   hand[5].x=.25
   hand[4].x=window.fold ? .08 : .4
   if(window.curl)hand[window.curl+3]={x:0,y:0,z:1}
   const pointer=hand.map(()=>({x:.27,y:.45,z:0}))
   for(let i=5;i<8;i++){
     pointer[i].z=(8-i)*.03
     pointer[i].x+=(8-i)*(window.angle||0)
   }
   pointer[17].x=.37
   pointer[18].x=.4
   pointer[19].x=.43
   pointer[20].x=window.pinky ? .36 : .46
   pointer[12].x=.46
   pointer[4].x=window.move?.45:window.pinch?.28:.36
   if(window.leftOnly)return {landmarks:[hand],worldLandmarks:[hand],handedness:[[{categoryName:'Left'}]]}
   return {landmarks:[hand,pointer],worldLandmarks:[hand,pointer],handedness:[[{categoryName:'Left'}],[{categoryName:'Right'}]]}
 }
}}
export async function loadFace(){return {
 close(){},
 detectForVideo(){
   const p=Array.from({length:478},()=>({x:.35,y:.35}))
   const msg=document.querySelector('#prompt').textContent
   const i=Number(msg.match(/(\\d+) \\//)?.[1]||1)-1
   const test=msg.startsWith('Precision')
   const [x,y]=(test?[[.28,.31],[.71,.68],[.72,.32],[.29,.69]]:[[.5,.5],[.12,.18],[.5,.18],[.88,.18],[.88,.5],[.88,.81],[.5,.81],[.12,.81],[.12,.5]])[i]
   for(const k of [133,263])p[k].x+=.1
   for(const k of [159,386])p[k].y-=.04
   for(const k of [468,473])p[k]={x:.4+(x-.5)*.02,y:.35+(y-.5)*.01}
   return {faceLandmarks:[p]}
 }
}}
`,
    }),
  )
  const port = Number(process.env.HANDLAB_TEST_PORT || 5173)
  await page.goto(`http://127.0.0.1:${port}/`)
  await page.click('#demo')
  await page.hover('#screen')
  await page.mouse.down()
  await page.waitForFunction(() =>
    document.querySelector('#moveStatus').innerText.includes('held'),
  )
  await page.keyboard.press('q')
  assert.equal(await page.innerText('#casts'), '1')
  await page.keyboard.press('d')
  await page.keyboard.press('f')
  assert.deepEqual(await page.locator('.spells small').allTextContents(), [
    '1',
    '1',
  ])
  await page.mouse.up()
  await page.waitForSelector('#moveStatus', { state: 'hidden' })
  if (process.env.HANDLAB_PREVIEW === '1') {
    // The demo only uses scripted inputs. Capture it before camera setup.
    await page.screenshot({ path: 'docs/playground.png', fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.setViewportSize({ width: 1280, height: 800 })
  }
  await page.click('#settings')
  await page.locator('#speed').press('Home')
  await page.keyboard.press('Escape')
  await page.click('#camera')
  await page.waitForSelector('#ls.on')
  await page.waitForFunction(() =>
    document.querySelector('#aimHint').textContent.includes('steer'),
  )
  await page.evaluate(() => (window.angle = 0.008))
  await page.waitForTimeout(400)
  await page.keyboard.press('c')
  await page.waitForSelector('#rs.on')
  await page.waitForFunction(() =>
    document.querySelector('#aimHint').textContent.includes('steer'),
  )
  assert.equal(await page.innerText('#hits'), '0')
  await page.evaluate(() => (window.pinch = true))
  await page.waitForFunction(
    () => document.getElementById('hits').textContent === '1',
  )
  await page.waitForTimeout(170)
  assert.equal(await page.innerText('#accuracy'), '100%')
  await page.evaluate(() => (window.pinch = false))
  await page.waitForTimeout(150)
  await page.evaluate(() => (window.move = true))
  await page.waitForFunction(() =>
    document.querySelector('#moveStatus').innerText.includes('held'),
  )
  await page.evaluate(() => (window.angle = -0.004))
  await page.waitForTimeout(250)
  assert.equal(await page.innerText('#accuracy'), '100%')
  await page.evaluate(() => (window.move = false))
  await page.waitForSelector('#moveStatus', { state: 'hidden' })
  await page.click('#hand')
  assert.equal(await page.getAttribute('#hand', 'aria-pressed'), 'true')
  await page.waitForTimeout(150)
  await page.evaluate(() => (window.move = true))
  await page.waitForSelector('#moveStatus')
  for (const [i, key] of [
    [5, 'W'],
    [9, 'E'],
    [13, 'R'],
    [17, 'D'],
  ]) {
    await page.evaluate((i) => (window.curl = i), i)
    await page.waitForSelector('.key.down')
    await page.waitForTimeout(160)
    assert.deepEqual(await page.locator('.key.down b').allTextContents(), [key])
    assert.match(await page.innerText('#moveStatus'), /Left click/)
    await page.evaluate(() => (window.curl = null))
    await page.waitForSelector('.key.down', { state: 'detached' })
  }
  for (const [gesture, selector] of [
    ['fold', '.keys .key:first-child.down'],
    ['pinky', '.spells .key:last-child.down'],
  ]) {
    await page.evaluate((g) => (window[g] = true), gesture)
    await page.waitForSelector(selector)
    await page.waitForTimeout(220)
    assert.match(await page.innerText('#moveStatus'), /Left click held/)
    await page.evaluate((g) => (window[g] = false), gesture)
    await page.waitForSelector(selector, { state: 'detached' })
  }
  await page.evaluate(() => (window.move = false))
  await page.waitForSelector('#moveStatus', { state: 'hidden' })
  assert.deepEqual(await page.locator('.key small').allTextContents(), [
    '1',
    '1',
    '1',
    '1',
    '1',
    '1',
  ])
  await page.evaluate(() => (window.leftOnly = true))
  await page.click('#laser')
  await page.waitForFunction(
    () => document.querySelector('#rs').textContent === 'Mouse',
  )
  await page.click('#reset')
  await page.hover('#screen')
  await page.evaluate(() => (window.fold = true))
  await page.waitForFunction(
    () => document.querySelector('#hits').textContent === '1',
  )
  await page.evaluate(() => {
    window.fold = window.leftOnly = false
  })
  await page.click('#eyes')
  await page.waitForFunction(
    () => document.getElementById('error').textContent.includes('px'),
    null,
    { timeout: 32000 },
  )
  assert.ok(parseFloat(await page.innerText('#error')) < 10)
  await page.click('#camera')
  assert.equal(
    await page.evaluate(() => window.stream.getTracks()[0].readyState),
    'ended',
  )
  assert.deepEqual(errors, [])
  console.log(
    'Browser checks passed for demo, shooting, laser steering, casting while holding, gaze calibration and camera stop.',
  )
} finally {
  await browser.close()
}
