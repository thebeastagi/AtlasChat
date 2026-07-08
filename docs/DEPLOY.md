# AtlasChat — Deployment (Cloudflare)

> ⚠️ **Gated.** Public deployment, exposing the A100 publicly, and pointing
> `chat.thebeastagi.com` anywhere all require The Beast's explicit publishing
> gate (Robin's approval). This document is the runbook; it is not authorization
> to deploy.

## Prerequisites

- A Cloudflare account with Workers + D1 + KV enabled.
- `wrangler` authenticated: `npx wrangler login` (or a scoped `CLOUDFLARE_API_TOKEN`).
- A reachable ATLAS endpoint (the CF tunnel to the A100's `atlas api serve`, or a port-forward for staging).

## 1. Create the D1 database and KV namespace

```bash
npx wrangler d1 create atlaschat
npx wrangler kv namespace create RATE_LIMIT
```

Copy the returned `database_id` and KV `id` into `wrangler.jsonc`, replacing
`REPLACE_WITH_D1_DATABASE_ID` and `REPLACE_WITH_KV_NAMESPACE_ID`.

## 2. Apply migrations

```bash
npx wrangler d1 migrations apply atlaschat --remote
```

## 3. Set secrets (never commit these)

```bash
npx wrangler secret put ATLAS_BASE_URL     # e.g. https://atlas.thebeastagi.com/v1
npx wrangler secret put ATLAS_API_KEY      # the ATLAS Bearer key
# Optional MCP secrets (see docs/MCP.md):
npx wrangler secret put MCP_GRAPHPALACE_URL
npx wrangler secret put MCP_GRAPHPALACE_TOKEN
```

## 4. Build + deploy

```bash
npm run build          # SPA -> dist/client
npx wrangler deploy    # uploads Worker + assets
```

## 5. Custom domain (gated)

Only after approval: bind `chat.thebeastagi.com` to the Worker in the Cloudflare
dashboard (Workers Routes / Custom Domains). The A100 stays reachable **only**
through the existing authenticated tunnel — never expose `:8080` directly.

## Cost / exposure guardrails

The A100 is ~\$3.7/hr and serializes inference. Before any public exposure:
- Set a conservative `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_SECS`.
- Consider an allowlist / lightweight session gate at the Worker.
- Agree a request/cost cap with ops. The single backend must not be queued out.

## Rollback

`npx wrangler rollback` reverts to the previous Worker version. Static assets are
versioned with each deploy.
