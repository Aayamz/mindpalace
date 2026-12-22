// Shared helpers for turning local agent history into MindPalace memory entries.
import crypto from 'node:crypto'

export const TEXT_LIMIT = 3800

const SCOPE_RULES = [
  ['selling', /(^|[\s_-])(selling|sellbird|outreach|prospect|prospects|sales|crm|client|clients|lead|leads|pricing|invoice)([\s_-]|$)/],
  ['video', /(^|[\s_-])(video|motion|reel|reels|episode|episodes|shot|shots|shotcraft|film|films|pacing|hyperframes|remotion|youtube)([\s_-]|$)/],
  ['code', /(^|[\s_-])(code|coding|engineering|typescript|javascript|react|refactor|bug|bugs|testing|test|api|database|supabase|vite|build|deploy|agent|agents)([\s_-]|$)/],
]

/** Infer a MindPalace scope from free text; falls back when nothing matches. */
export function inferScopeFromText(blob, fallback = 'global') {
  const text = String(blob || '').toLowerCase()
  for (const [scope, pattern] of SCOPE_RULES) {
    if (pattern.test(text)) return scope
  }
  return fallback
}

/** Collapse whitespace and cap length without cutting mid-word when possible. */
export function clip(text, max = TEXT_LIMIT) {
  const clean = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.7 ? cut.slice(0, space) : cut).trimEnd()}…`
}

export function isoFromMs(ms, fallback = Date.now()) {
  const value = Number(ms)
  const date = Number.isFinite(value) && value > 0 ? new Date(value) : new Date(fallback)
  return Number.isNaN(date.getTime()) ? new Date(fallback).toISOString() : date.toISOString()
}

export function isoFromDate(raw, fallback = Date.now()) {
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw)
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString()
  }
  return new Date(fallback).toISOString()
}

/** Stable short hash for generated ids. */
export function shortHash(input, length = 10) {
  return crypto.createHash('sha256').update(String(input)).digest('hex').slice(0, length)
}

/** Strip common wrapper tags from Antigravity user requests. */
export function stripRequestTags(raw) {
  let text = String(raw || '')
  const request = text.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i)
  if (request) text = request[1]
  return text
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/@\[[^\]]+\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Best-effort secret redaction before history leaves the machine.
 * This is not a guarantee; curated vaults are still preferred over raw transcripts.
 */
export function redactSecrets(text) {
  return String(text || '')
    .replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, '[redacted-key]')
    .replace(/\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, '[redacted-token]')
    .replace(/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, '[redacted-token]')
    .replace(/\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, '[redacted-token]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[redacted-key]')
    .replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{12,}/gi, '$1 [redacted]')
    .replace(
      /\b(api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|secret)\b(\s*[:=]\s*)("[^"]{6,}"|'[^']{6,}'|[^\s"',;]{6,})/gi,
      '$1$2[redacted]',
    )
}

export function slugify(text, max = 40) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max) || 'entry'
}
