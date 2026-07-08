# AtlasChat — Architecture

AtlasChat is a single Cloudflare Worker that serves a React SPA and a small API.
There is no origin server and no external database beyond Cloudflare primitives.

## Components

| Layer | Tech | Role |
|---|---|---|
| Frontend | React 18 + Vite, built to `dist/client` | Chat UI, reasoning panel, local-first history, Verify badge. |
| Static serving | Worker `ASSETS` binding (SPA fallback) | Serves the built SPA; unknown routes → `index.html`. |
| API | [Hono](https://hono.dev) on Workers | `/api/*` — chat proxy, models, conversations, MCP, verify. |
| Sync store | D1 (SQLite) | **Opt-in** conversation sync. Local-first is the default. |
| Rate limiting | KV | Per-IP fixed-window budget in front of the single A100. |
| Model backend | ATLAS `atlas api serve` (OpenAI-compatible) | `olmo3-32b` on one A100, reached over the CF tunnel. |

## Request flow (`/api/chat`)

1. Browser POSTs `{ messages }` to the Worker.
2. Worker checks the per-IP KV rate limit → early `429` with `Retry-After` if exceeded (protects the serialized single-model backend).
3. Worker builds the upstream request: sets `model=olmo3-32b`, **floors `max_tokens` at `ATLAS_DEFAULT_MAX_TOKENS` (≥ 2048)**, and injects the origin `Authorization: Bearer` (secret, never sent to the browser).
4. Worker `fetch`es ATLAS `/v1/chat/completions` with `stream: true`.
5. The upstream SSE is streamed through **unmodified**. ATLAS emits `: keep-alive` comments during prefill/think so Cloudflare won't 524 on long 32B reasoning.
6. The client splits the stream into a `<think>` reasoning channel and the visible-answer channel (tolerant of tags split across chunks) and renders both live.

## Why the `max_tokens` floor matters

OLMo-3-*Think* emits its chain-of-thought inside `<think>…</think>` before the
visible answer. If `max_tokens` is too small, the entire budget is consumed
inside `<think>` and the visible answer comes back **empty** — this is the
documented answer-reserve bug (ATLAS #168). AtlasChat floors `max_tokens` server
-side so the UI never silently shows a blank assistant turn.

## Data & privacy

- **Local-first:** conversations are stored in the browser via IndexedDB
  (`src/lib/store.ts`). Nothing is sent to D1 unless the user opts into sync.
- **Opt-in sync:** the `/api/conversations` routes key everything on an opaque,
  client-generated `x-atlas-session` header — no accounts, no email, no PII.
- **Secrets:** `ATLAS_BASE_URL` / `ATLAS_API_KEY` are Worker secrets, never in
  source and never delivered to the client.

## Roadmap: the "Verify this answer" wedge

`/api/verify` today returns a SHA-256 content digest + the model id — an honest
placeholder that commits to *what* was said and *which* model claims it. The
phase-3 upgrade wires ATLAS's native **ZK-Schnorr proof chain** (`atlas prove`)
behind this endpoint via a small fleet-internal HTTP shim over the tunnel, so the
badge becomes a cryptographic proof of weight provenance. This is the trust
differentiator vs. every closed chat app; it is intentionally shipped as a
labeled placeholder until the proof shim lands, to avoid claiming more than the
system delivers.

## Phase-2 hardening (not in this build)

- Durable Object per-session **token** budget (finer than per-IP requests).
- Encrypted opt-in sync (client-held keys).
- In-UI MCP tool palette + tool-call rendering.
- Multi-node model routing (federation) — the decentralized-serving endgame.
