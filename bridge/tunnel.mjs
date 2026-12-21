// Bridge + HTTPS tunnel in one command — this is what the Vercel dashboard needs.
//   node tunnel.mjs
// Why: the dashboard is https (aayam-command-center.vercel.app). Browsers block
// an https page from calling http://127.0.0.1 (mixed content / private-network
// access), so the dashboard says "bridge offline" even while the bridge terminal
// is running fine. The tunnel gives the bridge a public https URL the dashboard
// is allowed to call. The bridge token still guards every route except /health,
// so keep the tunnel URL + token private and do not share them.
//
// Tunnel providers, in order:
//   1. tunnelmole via npx (no account, free):  npx -y tunnelmole 8790
//   2. cloudflared if installed:               cloudflared tunnel --url http://127.0.0.1:8790
// Override with TUNNEL=tunnelmole|cloudflared. Port with BRIDGE_PORT.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.BRIDGE_PORT || 8790)
const provider = (process.env.TUNNEL || 'tunnelmole').toLowerCase()

const bridge = spawn(process.execPath, [path.join(dir, 'server.mjs')], { stdio: 'inherit', env: process.env })

const localTmole = path.join(dir, 'node_modules', '.bin', process.platform === 'win32' ? 'tmole.cmd' : 'tmole')
const tunnelCmd = provider === 'cloudflared'
  ? { cmd: 'cloudflared', args: ['tunnel', '--url', `http://127.0.0.1:${PORT}`] }
  : fs.existsSync(localTmole)
    ? { cmd: localTmole, args: [String(PORT)] }
    : { cmd: process.platform === 'win32' ? 'npx.cmd' : 'npx', args: ['-y', 'tunnelmole', String(PORT)] }

console.log(`\nStarting ${provider} tunnel to http://127.0.0.1:${PORT} …`)
const tunnel = spawn(tunnelCmd.cmd, tunnelCmd.args, { shell: process.platform === 'win32' })

let announced = false
const onData = chunk => {
  const text = chunk.toString()
  process.stdout.write(text)
  const m = text.match(/https:\/\/[a-z0-9-]+\.(?:tunnelmole\.net|trycloudflare\.com)/i)
  if (m && !announced) {
    announced = true
    fs.writeFileSync(path.join(dir, 'tunnel-url.txt'), m[0] + '\n')
    let token = ''
    try { token = fs.readFileSync(path.join(dir, 'token.txt'), 'utf8').trim() } catch {}
    console.log(`
============================================================
 BRIDGE IS LIVE FOR THE DASHBOARD
 1. Open https://aayam-command-center.vercel.app
 2. Talk panel -> Bridge endpoint:  ${m[0]}
 3. Bridge token: paste the contents of token.txt${token ? '' : ' (created on first bridge run)'}
 4. Hit Presence, then Sync to bridge.
 Keep this window open. URL changes each restart — re-paste it.
 Do not share the URL or token.
============================================================
`)
  }
}
tunnel.stdout.on('data', onData)
tunnel.stderr.on('data', onData)
tunnel.on('error', e => {
  console.error(`\nTunnel failed to start (${e.message}).`)
  console.error(provider === 'cloudflared'
    ? 'Install cloudflared, or run:  TUNNEL=tunnelmole node tunnel.mjs'
    : 'Check Node/npx is installed and you are online, or install cloudflared and run:  TUNNEL=cloudflared node tunnel.mjs')
  bridge.kill(); process.exit(1)
})
tunnel.on('exit', code => { console.error(`\nTunnel exited (${code}). Bridge stopping.`); bridge.kill(); process.exit(code ?? 1) })
bridge.on('exit', code => { console.error(`\nBridge exited (${code}). Tunnel stopping.`); tunnel.kill(); process.exit(code ?? 1) })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { tunnel.kill(); bridge.kill(); process.exit(0) })
