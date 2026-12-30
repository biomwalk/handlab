import { createHash } from 'node:crypto'
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

// Fetch the original MediaPipe models on clean installs. Validate both
// downloaded and pre-existing files before bundling them into either app.
const models = {
  hand: 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
  face: '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
}
for (const [name, expected] of Object.entries(models)) {
  const file = `public/${name}.task`
  const model = `${name}_landmarker`
  const url = `https://storage.googleapis.com/mediapipe-models/${model}/${model}/float16/1/${model}.task`
  const cached = existsSync(file)
  let data
  if (cached) {
    data = readFileSync(file)
  } else {
    console.log(`Downloading ${file} from ${url}`)
    const response = await fetch(url, { signal: AbortSignal.timeout(60000) })
    if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${url}`)
    data = Buffer.from(await response.arrayBuffer())
  }
  if (createHash('sha256').update(data).digest('hex') !== expected)
    throw new Error(`Unexpected model in ${file}. Check the file against ${url}.`)
  if (!cached) writeFileSync(file, data, { flag: 'wx' })
}

cpSync('node_modules/@mediapipe/tasks-vision/wasm', 'public/wasm', {
  recursive: true,
})
