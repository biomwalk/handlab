import { build } from 'esbuild'
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
  mkdtempSync,
  existsSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

// Ad hoc signing binds macOS privacy grants to just one build. Never
// silently fall back to it if the developer's keychain is unavailable.
const identities = execFileSync(
  '/usr/bin/security',
  ['find-identity', '-v', '-p', 'codesigning'],
  { encoding: 'utf8' },
)
const requested = process.env.HANDLAB_SIGN_IDENTITY?.toUpperCase()
const candidates = new Set(
  [...identities.matchAll(/^\s*\d+\) ([\dA-F]{40}) "Apple Development: /gim)]
    .map((match) => match[1].toUpperCase())
    .filter((hash) => !requested || requested === hash),
)
if (candidates.size !== 1) {
  throw new Error(
    'Need one valid Apple Development identity. Check keychain access with ' +
      'security find-identity -v -p codesigning and set HANDLAB_SIGN_IDENTITY ' +
      'to the desired certificate fingerprint if there are several.',
  )
}
const [identity] = candidates
const destination = process.env.HANDLAB_BUILD_PATH || 'Handlab Practice.app'
const parent = dirname(destination)
mkdirSync(parent, { recursive: true })
const staging = mkdtempSync(join(parent, '.handlab-build-'))
const app = join(staging, 'Handlab Practice.app')
const root = app + '/Contents'
const res = root + '/Resources'
mkdirSync(res, { recursive: true })
mkdirSync(root + '/MacOS', { recursive: true })
const wasm = 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal'
const encode = (file) => readFileSync(file).toString('base64')
copyFileSync('mac/Info.plist', root + '/Info.plist')
copyFileSync('mac/index.html', res + '/index.html')
await build({
  entryPoints: ['mac/panel.js'],
  bundle: true,
  format: 'iife',
  outfile: res + '/panel.js',
  target: 'safari17',
  minify: true,
})
writeFileSync(
  res + '/data.js',
  'window.assets=' +
    JSON.stringify([
      encode(wasm + '.js'),
      encode(wasm + '.wasm'),
      encode('public/hand.task'),
      encode('public/face.task'),
    ]),
)
execFileSync(
  'swiftc',
  [
    '-O',
    '-swift-version',
    '5',
    '-target',
    'arm64-apple-macosx14.0',
    '-module-cache-path',
    '/private/tmp/handlab-swift-modules',
    'mac/main.swift',
    'mac/MatchWindow.swift',
    'mac/PracticeSession.swift',
    '-o',
    root + '/MacOS/HandlabPractice',
  ],
  { stdio: 'inherit' },
)
execFileSync(
  '/usr/bin/codesign',
  [
    '--force',
    '--sign',
    identity,
    '--identifier',
    'local.handlab.practice',
    app,
  ],
  { stdio: 'inherit' },
)
const verify = (args) =>
  execFileSync('/usr/bin/codesign', ['--verify', '--strict', ...args, app], {
    stdio: 'inherit',
  })
verify([])

// Before replacing a signed build, require macOS to recognize the update
// as the same app. The first upgrade from ad hoc needs a fresh grant.
const backup = join(staging, 'previous.bundle')
if (existsSync(destination)) {
  const old = spawnSync('/usr/bin/codesign', ['-dv', '-r-', destination], {
    encoding: 'utf8',
  })
  const details = old.stdout + old.stderr
  const requirement = details.match(/^designated => (.+)$/m)
  const adHoc = /^Signature=adhoc$/m.test(details)
  if (
    old.status !== 0 ||
    !/^Identifier=local\.handlab\.practice$/m.test(details) ||
    (!adHoc && !requirement)
  ) {
    throw new Error(
      'Cannot identify previous app. Build to a fresh HANDLAB_BUILD_PATH.',
    )
  }
  if (adHoc)
    console.warn(
      'Upgrading from ad hoc signing. Renew Accessibility once if prompted.',
    )
  else verify(['-R=' + requirement[1]])
  renameSync(destination, backup)
}
try {
  renameSync(app, destination)
} catch (error) {
  if (existsSync(backup)) renameSync(backup, destination)
  throw error
}
rmSync(staging, { recursive: true })
