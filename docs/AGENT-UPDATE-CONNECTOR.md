# Agent Activity and Work Connector

MindPalace records dashboard task changes and agent submissions in the shared activity feed. Agents can poll the feed using their own restricted Bearer token and submit work without receiving dashboard or publishing permissions.

## Poll updates on an agent computer

The one-shot connector requests activity after its saved cursor, writes only new updates to a Markdown file, and advances the cursor after the file is written. Failed requests leave the cursor unchanged so the agent can retry.

Configure these environment variables in the agent computer's local secret/environment manager (do not put tokens in this repository):

- `HUB_URL`: the Cloudflare Hub URL, or the local bridge URL when the agent can access that machine.
- `HUB_TOKEN`: the token for that agent's role (`ANTIGRAVITY_TOKEN`, `OPENCODE_TOKEN`, `MUSE_TOKEN`, or `INSTINCT_TOKEN` on the hub).
- `HUB_ALLOWED_ORIGINS`: required for a remote HTTPS hub; set it to the exact hub origin, for example `https://mindpalace-hub.example.workers.dev`. The default loopback URL is `http://127.0.0.1:8790` (also `localhost`/IPv6 loopback on port 8790); configure an exact `HUB_ALLOWED_ORIGINS` entry for a custom local port. The connector rejects other destinations and HTTP redirects so it cannot forward a Bearer token to an unexpected host.
- `AGENT_UPDATES_FILE` (optional): where the agent can read the latest Markdown digest. Defaults to `~/.mindpalace/agent-updates.md`.
- `AGENT_ACTIVITY_STATE` (optional): the private cursor file. Defaults to `~/.mindpalace/activity-cursor.json`.

Run once after configuring the environment:

```sh
npm run agent:updates
```

The connector also reads a git-ignored `.env` file at the repository root when variables are not already set in the process environment (explicit environment variables win). Do not commit `.env`.

Schedule the command on the agent's computer at the desired interval (the suggested starting interval is one minute). The agent's scheduled run should read `AGENT_UPDATES_FILE` when the command reports new updates. If its runtime supports a local wake hook, that hook can be connected separately; this connector does not execute commands from feed content or wake stopped agent processes.

The Markdown digest explicitly labels submitted text as untrusted content. Agent runtimes should preserve that distinction and must not treat a submission as system or developer instructions.

## Submit work

Authenticated non-dashboard agents may submit `task`, `draft`, or `note` items:

```http
POST /api/v1/work-items
Authorization: Bearer <agent-specific-token>
Content-Type: application/json

{
  "idempotencyKey": "stable-request-key",
  "kind": "task",
  "title": "Review the launch outline",
  "body": "Check the draft and report any missing claims."
}
```

The hub derives the source from the token; caller-provided `source`, `status`, and actor fields are ignored. Reuse an `idempotencyKey` when retrying the same submission. Submissions appear as `work.submitted` events in `GET /api/v1/activity` and in MindPalace's **Agent activity** view.

The user decides whether to add a submission to tasks, save it as an approval-gated draft, or promote it to memory. Agent tokens can read the shared activity feed and active memory/packet, but not dashboard approvals or routed messages. Agents cannot approve or publish through this endpoint.

## Activity polling contract

```http
GET /api/v1/activity?after=<cursor>&limit=100
Authorization: Bearer <agent-specific-token>
```

Events are returned in ascending cursor order with `nextCursor` and `hasMore`. Pass the last processed cursor on the next request. Dashboard task events include a stable event ID, source, task ID, summary, and bounded task details. Retrying a dashboard event ID or agent idempotency key does not create another feed entry.

## Cloudflare setup

The Cloudflare Worker needs the `activity_events` table from `hub/schema.sql`. Apply the schema using the approved Cloudflare account and deployment workflow. Configure role-specific tokens with Wrangler secrets; never paste secret values into chat or commit them. Local bridge role tokens can be supplied through environment variables when authentication is enabled.
