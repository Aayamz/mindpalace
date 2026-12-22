// Aggregates every local memory source into one LWW-safe entry list.
import { pathToFileURL } from 'node:url'
import { collectEccEntries, discoverEccVaults } from './ecc-vault.mjs'
import { collectAntigravityEntries, discoverAntigravityHome } from './antigravity-memory.mjs'
import { collectOpencodeEntries, discoverOpencodeDb } from './opencode-memory.mjs'
import { redactSecrets } from './memory-utils.mjs'

export const DEFAULT_SOURCES = ['ecc', 'antigravity', 'opencode']

export function parseSources(raw, fallback = DEFAULT_SOURCES) {
  const list = String(raw || '')
    .split(',')
    .map(item => item.trim().toLowerCase())
    .filter(Boolean)
  const known = list.filter(item => DEFAULT_SOURCES.includes(item))
  return known.length ? [...new Set(known)] : [...fallback]
}

/** Describe where each source will be read from, for startup logs. */
export function describeSources({ env = process.env, homeDir, cwd } = {}) {
  return {
    ecc: discoverEccVaults({ env, homeDir, cwd }),
    antigravity: discoverAntigravityHome({ env, homeDir }),
    opencode: discoverOpencodeDb({ env, homeDir }),
  }
}

/**
 * Collect and deduplicate all configured sources.
 * Duplicate ids keep the newest updatedAt. Every text is redacted once here.
 */
export async function collectAllSources({
  sources = DEFAULT_SOURCES,
  env = process.env,
  homeDir,
  cwd,
  maxEntries = 800,
  eccDirs,
  antigravityHome,
  opencodeDb,
  maxSessions,
  now = Date.now(),
} = {}) {
  const enabled = parseSources(Array.isArray(sources) ? sources.join(',') : sources)
  const stats = {}
  const all = []

  if (enabled.includes('ecc')) {
    const dirs = eccDirs ?? discoverEccVaults({ env, homeDir, cwd })
    const result = collectEccEntries({ dirs, env, homeDir, cwd })
    stats.ecc = {
      dirs,
      entries: result.entries.length,
      files: result.files,
      skipped: result.skipped,
    }
    all.push(...result.entries)
  }

  if (enabled.includes('antigravity')) {
    const home = antigravityHome ?? discoverAntigravityHome({ env, homeDir })
    const result = collectAntigravityEntries({ homeDir: home, maxSessions })
    stats.antigravity = {
      home,
      entries: result.entries.length,
      sessions: result.sessions,
      skipped: result.skipped,
    }
    all.push(...result.entries)
  }

  if (enabled.includes('opencode')) {
    const dbPath = opencodeDb ?? discoverOpencodeDb({ env, homeDir })
    const result = await collectOpencodeEntries({ dbPath, maxSessions, homeDir })
    stats.opencode = {
      dbPath,
      entries: result.entries.length,
      sessions: result.sessions,
      skipped: result.skipped,
      ...(result.error ? { error: result.error } : {}),
    }
    all.push(...result.entries)
  }

  const byId = new Map()
  for (const entry of all) {
    if (!entry?.id || !entry?.text) continue
    const normalized = {
      ...entry,
      text: redactSecrets(entry.text),
      updatedAt: entry.updatedAt || new Date(now).toISOString(),
    }
    const existing = byId.get(normalized.id)
    if (!existing || Date.parse(normalized.updatedAt) >= Date.parse(existing.updatedAt)) {
      byId.set(normalized.id, normalized)
    }
  }

  const entries = [...byId.values()]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, maxEntries)

  return { entries, stats, sources: enabled }
}

async function main() {
  const described = describeSources()
  console.log(`ECC vaults: ${described.ecc.length ? described.ecc.join(' | ') : '(none found)'}`)
  console.log(`Antigravity: ${described.antigravity || '(not found)'}`)
  console.log(`OpenCode DB: ${described.opencode || '(not found)'}`)
  const { entries, stats, sources } = await collectAllSources({
    sources: parseSources(process.env.MEMORY_SOURCES || process.env.SOURCES),
  })
  for (const source of sources) {
    const stat = stats[source] || {}
    const where = stat.home || stat.dbPath || (stat.dirs?.length ? stat.dirs.join(' | ') : '')
    console.log(`- ${source}: ${stat.entries ?? 0} entries${stat.skipped ? ` (${stat.skipped} skipped)` : ''}${where ? ` <- ${where}` : ''}`)
  }
  console.log(`Total: ${entries.length} unique entries`)
  for (const entry of entries.slice(0, 10)) {
    console.log(`  ${entry.updatedAt.slice(0, 10)} [${entry.source}/${entry.scope}] ${entry.text.split('\n')[0].slice(0, 100)}`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
