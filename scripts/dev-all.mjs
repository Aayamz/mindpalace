// One-command local stack for MindPalace:
//   hub (bridge/server.mjs) + ECC worker (bridge/worker.mjs) + web (Vite)
//
// Usage: npm start            (dev server on http://127.0.0.1:4174)
//        npm start -- --prod  (serve built dist/ instead of dev server)
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { discoverEccVaults } from '../bridge/ecc-vault.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
const args = process.argv.slice(2)
const prod = args.includes('--prod')

const HUB_PORT = Number(process.env.BRIDGE_PORT || 8790)
const WEB_PORT = Number(process.env.WEB_PORT || 4174)
const HUB_URL = `http://127.0.0.1:${HUB_PORT}`
// The worker can push to a deployed Cloudflare Hub instead of the local one.
const WORKER_HUB_URL = (process.env.WORKER_HUB_URL || process.env.HUB_URL || HUB_URL).replace(/\/$/, '')
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`

const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR
const colors = { hub: 36, worker: 33, web: 35, run: 32 }
function log(name, line) {
  const tag = `[${name}]`.padEnd(8)
  const text = useColor && colors[name] ? `\x1b[${colors[name]}m${tag}\x1b[0m` : tag
  process.stdout.write(`${text} ${line}\n`)
}

const children = []
let shuttingDown = false

function pipeLines(stream, name, stripPrefix) {
  let buffer = ''
  stream.setEncoding('utf8')
  stream.on('data', chunk => {
    buffer += chunk
    let idx
    while ((idx = buffer.indexOf('\n')) >= 0) {
      let line = buffer.slice(0, idx).replace(/\r$/, '')
      buffer = buffer.slice(idx + 1)
      if (stripPrefix && line.startsWith(stripPrefix)) line = line.slice(stripPrefix.length)
      if (line.trim()) log(name, line)
    }
  })
  stream.on('end', () => {
    let line = buffer.trim()
    if (stripPrefix && line.startsWith(stripPrefix)) line = line.slice(stripPrefix.length)
    if (line.trim()) log(name, line)
  })
}

function start(name, scriptArgs, env = {}, stripPrefix = '') {
  const child = spawn(process.execPath, scriptArgs, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  children.push({ name, child })
  pipeLines(child.stdout, name, stripPrefix)
  pipeLines(child.stderr, name, stripPrefix)
  child.on('error', err => {
    log('run', `failed to start ${name}: ${err.message}`)
    shutdown(1)
  })
  child.on('exit', (code, signal) => {
    if (shuttingDown) return
    log('run', `${name} stopped unexpectedly (${signal || `exit ${code}`})`)
    shutdown(code || 1)
  })
  return child
}

function shutdown(code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  log('run', 'stopping hub, worker, and web server...')
  for (const { child } of children) {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) continue
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    } else {
      child.kill('SIGTERM')
    }
  }
  if (!children.length) process.exit(code)
  const delay = process.platform === 'win32' ? 250 : 800
  setTimeout(() => process.exit(code), delay).unref()
  // Keep the event loop alive for that short delay even if no handles remain.
  setTimeout(() => {}, delay + 50)
}

async function hubHealthy() {
  try {
    const res = await fetch(`${HUB_URL}/health`, { signal: AbortSignal.timeout(1000) })
    return res.ok
  } catch {
    return false
  }
}

async function waitForHub(timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await hubHealthy()) return true
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return false
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => shutdown(0))
}

if (!fs.existsSync(viteBin)) {
  console.error('Missing node_modules. Run "npm install" first.')
  process.exit(1)
}
if (prod && !fs.existsSync(path.join(root, 'dist', 'index.html'))) {
  console.error('No production build found. Run "npm run build" first, or use "npm start" for the dev server.')
  process.exit(1)
}

const vaults = discoverEccVaults()
log('run', 'MindPalace local stack')
log('run', `  Web UI : ${WEB_URL}${prod ? ' (preview build)' : ''}`)
log('run', `  Hub    : ${HUB_URL}${process.env.BRIDGE_TOKEN ? ' (BRIDGE_TOKEN auth enabled)' : ''}`)
log('run', `  Worker : pushing to ${WORKER_HUB_URL}${WORKER_HUB_URL === HUB_URL ? ' (local hub)' : ' (remote hub)'}`)
log('run', `  Vaults : ${vaults.length ? vaults.join(' | ') : '(none found - set ECC_MEMORY_DIR to override)'}`)

if (await hubHealthy()) {
  log('run', `local hub already running at ${HUB_URL} - reusing it`)
} else {
  start('hub', ['bridge/server.mjs'])
  if (!(await waitForHub())) {
    log('run', 'hub did not become healthy in time')
    shutdown(1)
  } else {
    log('run', 'local hub ready')
  }
}

if (!shuttingDown) {
  start('worker', ['bridge/worker.mjs'], {
    HUB_URL: WORKER_HUB_URL,
    HUB_TOKEN: process.env.HUB_TOKEN || process.env.BRIDGE_TOKEN || '',
  }, '[worker] ')
}

if (!shuttingDown) {
  const webArgs = [viteBin]
  if (prod) webArgs.push('preview')
  webArgs.push('--host', '127.0.0.1', '--port', String(WEB_PORT), '--strictPort')
  start('web', webArgs)
  log('run', `open ${WEB_URL} - memory auto-refreshes from the hub. Ctrl+C stops everything.`)
}
