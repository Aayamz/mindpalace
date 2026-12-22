import { describe, expect, it } from 'vitest'
import { CONNECT_COMMANDS, connectPromptFor } from '@/lib/connectPrompt'

const HUB = 'https://aayam-mindpalace-hub.mindpalace-hub.workers.dev'

describe('connectPromptFor', () => {
  it('gives Muse a ready-to-paste prompt with her own name and hub URL', () => {
    const prompt = connectPromptFor('jarvis', HUB)
    expect(prompt).toContain('You are Muse')
    expect(prompt).toContain(`HUB_URL=${HUB}`)
    expect(prompt).toContain('HUB_TOKEN=<your Muse token')
    expect(prompt).toContain('node bridge/connect.mjs status')
    expect(prompt).toContain('node bridge/connect.mjs sync')
    expect(prompt).toContain('node bridge/connect.mjs watch')
    expect(prompt).toContain('Notification for Muse')
    expect(prompt).toContain('~/.mindpalace/memory.md')
    expect(prompt).toContain('~/.mindpalace/agent-updates.md')
    expect(prompt).toContain('https://github.com/Aayamz/mindpalace.git')
  })

  it('gives Instinct the Instinct prompt with its own token placeholder', () => {
    const prompt = connectPromptFor('instinct', HUB)
    expect(prompt).toContain('You are Instinct')
    expect(prompt).toContain('HUB_TOKEN=<your Instinct token')
    expect(prompt).toContain('Notification for Instinct')
    expect(prompt).not.toContain('Notification for Muse')
  })

  it('supports Antigravity and OpenCode too', () => {
    expect(connectPromptFor('antigravity', HUB)).toContain('You are Antigravity')
    expect(connectPromptFor('opencode', HUB)).toContain('You are OpenCode')
  })

  it('never includes a real token value, only a placeholder', () => {
    for (const id of ['jarvis', 'instinct', 'antigravity', 'opencode'] as const) {
      const prompt = connectPromptFor(id, HUB)
      expect(prompt).toMatch(/HUB_TOKEN=<your [^>]+ token/)
      expect(prompt).not.toMatch(/HUB_TOKEN=[A-Za-z0-9_-]{8,}/)
    }
  })

  it('trims a trailing slash from the hub URL', () => {
    expect(connectPromptFor('jarvis', `${HUB}/`)).toContain(`HUB_URL=${HUB}\n`)
  })

  it('lists the core connect commands for the cheat sheet', () => {
    expect(CONNECT_COMMANDS.map(c => c.command)).toEqual([
      'node bridge/connect.mjs status',
      'node bridge/connect.mjs sync',
      'node bridge/connect.mjs watch',
      'node bridge/connect.mjs watch --once',
      'node bridge/connect.mjs remember "the fact"',
      'node bridge/connect.mjs draft "Title" "Exact wording"',
    ])
  })
})
