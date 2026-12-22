# TDD Evidence: Agent Activity and Work Inbox

**Source plan:** Conversation-derived first milestone (shared task updates, agent submissions, scheduled polling); no plan file supplied.

## User journeys

- As the dashboard user, I want task changes to be shared with connected agents so they know what changed and when.
- As an agent, I want to submit a task, draft, or note so the user can review and adopt it in MindPalace.
- As an agent running on a separate computer, I want to fetch new updates by cursor and read a local digest without exposing my token to an unexpected host.

## Task report and RED/GREEN evidence

| Behavior | RED evidence | GREEN validation | Guarantee |
|---|---|---|---|
| Agent and dashboard event normalization | `node --test bridge/activity.test.mjs` initially failed because `bridge/activity.mjs` did not exist. A later client-envelope test failed with “A task id and title are required” before the normalizer accepted the actual payload shape. | `node --test bridge/activity.test.mjs` — 8 passed; included in `npm run test:all`. | Agent source/status are derived from the authenticated role; dashboard task actor is forced; event kinds, titles, IDs, owners, and cursors are bounded/validated. |
| Local hub activity persistence and permissions | Integration test added before route implementation; initial run failed while the local server was still binding its ephemeral port. After the harness fix, route behavior was exercised against the real local HTTP server. | `node --test bridge/activity.test.mjs` — 8 passed; includes auth rejection, idempotency, Muse work submission, blocked approval/message/heartbeat access, deleted-memory filtering, memory-source collision protection, cursor reads, and HTTP 500 on disk-persistence failure. | Failed writes are not acknowledged as persisted; agents can read only activity and active memory/packet, not approvals/messages or deleted memory. |
| Agent update poller | `node --test bridge/agent-updates.test.mjs` initially failed because `bridge/agent-updates.mjs` did not exist. | `node --test bridge/agent-updates.test.mjs` — 6 passed; included in `npm run test:all`. | Poller validates allowed hub origins, rejects redirects, drains cursor pages, escapes Markdown metadata, labels submitted body as untrusted, and does not advance its cursor when a request fails. |
| Dashboard client and queued task activity | Added Vitest coverage for hub API calls, activity envelope/page validation, local outbox idempotency, malformed storage recovery, and task lifecycle event shapes. | `npm run test:all` — Vitest 51/51 and Node bridge tests 42/42 passed. | Malformed feed pages are rejected before cursor advancement; dashboard changes remain queued locally until the hub acknowledges them; duplicate task event IDs are idempotent. |
| Browser flow | Local-only Playwright smoke against an isolated temporary bridge; no live services or production data used. | Passed: task event appeared in Agent Activity, a synthetic Muse draft appeared and could be saved to approvals, the source was forced to Muse, approval writes with Muse credentials returned 403, and there were 0 console/page errors. | Dashboard-to-feed and agent-submission-to-review paths work in the browser. |

## Verification

- `npm run test:all` — PASS (51 Vitest tests + 42 Node tests).
- `npm run test:coverage` — PASS; 96.41% statements, 93.46% branches, 93.84% functions, 98.1% lines for the configured coverage set.
- `npm run lint` — PASS with React Hooks and selected JSX accessibility rules enabled; existing warnings remain elsewhere in the app for clickable static elements, effect state updates, and render-time ref reads. Review found no remaining actionable feed issues.
- `npm run build` — PASS; Vite reports the existing >500 kB bundle-size advisory.
- `npx tsc --noEmit --target ES2022 --module ESNext --moduleResolution bundler --lib ES2022,DOM hub/src/index.ts` — PASS.
- SQLite validation of `hub/schema.sql` — PASS; `activity_events` was created.
- `git diff --check` — PASS.

## Scope and known gaps

- Cloudflare deployment and D1 migration were not run. The Worker schema must be applied through the authorized Cloudflare workflow before remote agents can use these endpoints.
- Agent poller scheduling/wake-up is not configured on other computers. The connector is one-shot; each runtime must schedule it and read the digest. It does not execute content or wake a stopped agent.
- File uploads/R2 storage, Instinct connector, PWA, CMS, channel publishing, and Electron remain later milestones.
- Work is intentionally uncommitted and unpushed pending the user's preview, as requested.
