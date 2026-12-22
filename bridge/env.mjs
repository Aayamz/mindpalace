import fs from 'node:fs'

/** Load KEY=VALUE pairs from a .env file without overriding already-set env vars. */
export function loadEnvFile(file, env = process.env) {
  let content
  try {
    content = fs.readFileSync(file, 'utf8')
  } catch {
    return false
  }
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const separator = line.indexOf('=')
    if (separator < 1) continue
    const key = line.slice(0, separator).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
    if (env[key] !== undefined) continue
    let value = line.slice(separator + 1).trim()
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1)
    }
    env[key] = value
  }
  return true
}
