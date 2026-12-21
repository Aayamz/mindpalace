# Unified memory + agent routes — plan (ECC method)

ECC skills applied: api-design (versioned plural routes, explicit errors),
dashboard-builder (operator questions first), design-system (SX tokens),
security-review (token, localhost bind, no secrets in client), verification-loop.
Continuous-learning-v2 adapted: atomic entries, confidence, project scope —
hooks NOT enabled (conflicts with Muse memory + approval rule).

## Memory model
One packet format everywhere. Muse memory stays source of truth for
decisions; ECC local (opencode/Antigravity) contributes instincts; command
center holds operational state; Sellbird holds pipeline. Sync = packet
export/import or bridge API merge by entry id, newest wins, approval
before anything is shared outward.

Entry: { id, source, scope: global|project|selling|video|code, text,
confidence 0–1, updatedAt }

File contract: `memory-packet.json` = { entries: [...], exportedAt }.
Drop it in a shared folder / git repo both systems read, or POST it to
the bridge. Promotion rule (ECC): seen in 2+ projects → global.

## Routes
Local bridge on Aayam's system (bridge/server.mjs, zero deps):
- GET  /health
- POST /api/v1/messages            queue for jarvis|antigravity|opencode
- GET  /api/v1/messages?agent=X    agent polls when system is open
- POST /api/v1/messages/:id/reply  agent writes reply back
- GET  /api/v1/memory
- POST /api/v1/memory/sync

Dashboard sends to the configured endpoint; unreachable = stays queued
locally with honest status, copy fallback. Jarvis route today = queue +
copy into Muse (live reply needs Muse backend/API — not faked).
Antigravity/opencode route = bridge poll: a watcher prompt/script in
each tool checks the queue, acts, posts reply. When his system is off,
messages wait in queue — by design.

Security: bridge binds 127.0.0.1; tunnel exposure only with BRIDGE_TOKEN;
dashboard stores no secrets; Vercel SSO still guards deployed app.
Approval rule unchanged: nothing sends under Aayam's name without
exact-word approval, whatever the route.

## Open questions for Aayam
1. Bridge location: run on your PC always-on, or only during build sessions?
2. Shared memory transport: git repo, shared folder, or bridge API only?
3. Jarvis live route: queue+copy for now, or fund an API backend?
4. Which ECC instincts from opencode/Antigravity export first?

## Bridge offline from Vercel (fixed 22 Dec 2026)
https dashboard cannot call http://127.0.0.1 (mixed content/private-network
block) — looks like "bridge offline" while terminal runs fine. Run
`node tunnel.mjs` / start-with-tunnel-* in the bridge package, paste the
https://….tunnelmole.net URL as endpoint + token.txt token in Talk panel.
Dashboard now detects the blocked combo, explains it, and sends the
Authorization header (previously missing, sync would 401).
