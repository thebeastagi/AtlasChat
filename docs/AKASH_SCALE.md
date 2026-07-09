# ATLAS on Akash — Scale-Out Architecture

**Status:** design + manifests only. Nothing here deploys or spends. All real
`provider-services tx ...` steps are human-gated on Robin funding a pilot wallet
(see [`deploy/akash/README.md`](../deploy/akash/README.md)). Author: beast-engineer,
2026-07-09 (delegation #185).

> **Why now:** the single GCP A100 backend went dark on a tunnel outage and
> AtlasChat had **no backend at all**. A single lease — Akash or GCP — is a single
> point of failure. This document specifies a resilient, horizontally-scalable
> serving tier where **any one provider/replica can die without downing the
> service.**

---

## 1. Topology

```
                         ┌──────────────────────────────────────────────┐
   Browser ── HTTPS ──►  │  Cloudflare Worker (AtlasChat BFF + LOAD BAL) │
                         │  worker/lib/backendPool.ts                    │
                         │   • pool from ATLAS_BASE_URLS (comma-sep)     │
                         │   • round-robin + connect-time failover       │
                         │   • per-backend circuit breaker (KV)          │
                         │   • Bearer injection, rate-limit, max_tokens   │
                         └───────────────┬───────────────┬──────────────┘
                        HTTPS            │               │            HTTPS
                    ┌───────────────┐    │               │    ┌───────────────┐
                    │ Akash lease A │◄───┘               └───►│ Akash lease B │
                    │ provider P1   │                         │ provider P2   │
                    │ ATLAS × count │                         │ ATLAS × count │
                    │ A100-80GB     │                         │ A100-80GB     │
                    └───────────────┘                         └───────────────┘
                         (deploy-scale.yaml, one per provider — independent leases)
```

**Two independent axes of scale:**

| Axis | Mechanism | Buys you | File |
|---|---|---|---|
| **Within a lease** | `deployment.atlas.count: N` | N A100 replicas behind one URL; Akash round-robins the ingress | `deploy/akash/deploy-scale.yaml` |
| **Across providers** | Multiple *separate leases* on *different* providers, pooled at the Worker | Survives a whole-provider/datacenter outage (the real HA win) | Run the SDL 2–3×; add each URL to `ATLAS_BASE_URLS` |

> Akash gives **no anti-affinity guarantee** — `count: 3` replicas may land on one
> physical host. So `count` buys throughput + intra-provider HA; **cross-provider
> HA requires multiple leases.** Do both: e.g. 2 providers × count 1–2 each.

**The load balancer is the Cloudflare Worker itself** — globally distributed,
already the entry point, zero extra always-on box, no new SPOF. An optional
in-cluster HAProxy gateway ([`deploy-gateway.yaml`](../deploy/akash/deploy-gateway.yaml))
is provided for non-Cloudflare consumers who want one self-contained Akash URL.

---

## 2. Load balancing, health checks & failover (Worker)

Implemented in [`worker/lib/backendPool.ts`](../worker/lib/backendPool.ts), wired
into `worker/routes/chat.ts` and `worker/routes/models.ts`. **Backward compatible:**
if only `ATLAS_BASE_URL` is set it behaves exactly like the current single-backend
proxy.

- **Pool:** `ATLAS_BASE_URLS` = comma/whitespace-separated backend URLs (each incl.
  `/v1`). Precedence over `ATLAS_BASE_URL`. De-duplicated, trailing-slash-normalized.
- **Selection:** round-robin start offset (KV counter) so load spreads; healthy
  backends tried before any in cooldown.
- **Circuit breaker (per backend, in KV):** 3 consecutive failures → 30 s cooldown
  during which that backend is skipped; a success clears it. Advisory only — if KV
  is down we degrade to "try everything" (fail-open, never fail-closed).
- **Failover granularity — connect time only.** We retry to the next backend on a
  network error, `5xx`, or `429` *before the response body is streamed*. Once a
  backend returns a streamable `2xx`, its SSE body is piped straight through; we
  **never** fail over mid-stream (already-sent tokens can't be recalled). This is
  the correct behavior for a streaming proxy and matches how `chat.ts` already
  guards on `!res.ok || !res.body`.
- **Deterministic client errors (`4xx` except `429`) are returned as-is** — a bad
  request shouldn't cascade a retry storm across the whole pool.
- **Health surface:** `GET /api/models` now returns `replicas: { total, live }`
  from `poolHealth()`, giving the UI and any monitor live scale-out visibility.

**Backend readiness:** `atlas api serve` answers `GET /v1/models` once weights are
loaded; that is the health-check target for both the Worker breaker and the HAProxy
gateway. (Cold start = model download + load; keep the persistent `weights` volume
so restarts/relocations don't re-download the ~20–24 GB W4 weights.)

---

## 3. Autoscale / horizontal strategy

Akash has **no native autoscaler**. We use a control loop + human-gated spend:

1. **Signal (automatic, free).** A scheduled Worker Cron (or the existing fleet
   monitor) reads `poolHealth()` + upstream `429` / p95-latency counters and emits
   a scale **recommendation** ("2 live / 2 configured, p95 12 s, 429-rate 4 % →
   recommend +1 replica"). This is observation only — it never spends.
2. **Decision (human-gated).** Scaling up on Akash = money. Robin approves, then:
   - **Scale within a lease:** edit `count:` in `deploy-scale.yaml` and
     `provider-services tx deployment update deploy-scale.yaml --dseq <DSEQ> …`.
     Akash schedules the extra replica(s); the ingress starts round-robining to
     them once healthy. No Worker change.
   - **Scale across providers:** create a new lease from the SDL on another
     provider (§ deploy/akash/README.md runbook), then append its URL to
     `ATLAS_BASE_URLS` (`wrangler secret put ATLAS_BASE_URLS`). The Worker pool
     picks it up on next request; the breaker warms it in.
3. **Scale to zero / down.** Remove a URL from `ATLAS_BASE_URLS` (drains via the
   breaker), then `provider-services tx deployment close --dseq <DSEQ>` to stop
   billing. A **warm standby** lease (count 1 on a second provider) can stay up so
   failover is instant while the primary scales.

**Thresholds (starting point, tune on real telemetry):**
scale **up** when p95 TTFT > 8 s **or** sustained upstream 429-rate > 5 % for 10 min;
scale **down** when live replicas > 1 **and** p95 < 3 s **and** 429-rate ≈ 0 for 30 min.

---

## 4. Failure modes & how the design handles them

| Failure | Detection | Response |
|---|---|---|
| One replica hangs / OOMs | health check `GET /v1/models` fails | breaker trips → skipped; Akash restarts the replica; ingress serves the rest |
| Whole provider/datacenter down | all that lease's URLs fail | Worker pool routes to the *other* provider's lease (why we run ≥2) |
| Tunnel/origin outage (the July incident) | connect error on the single URL | with a pool, other backends absorb traffic; with one, `/api/models` shows `live:0` and the UI degrades honestly |
| Cold start after relocation | health check pending | persistent weights volume avoids re-download; breaker re-adds on `rise 2` |
| Cost spike / provider re-bid | lease closed by provider | standby lease keeps serving; re-create the primary from the SDL |
| KV unavailable | breaker read throws | fail-open: try every backend (never fail-closed) |

---

## 5. Cost model (indicative — re-verify live at deploy)

A100-80GB marketplace rate **~$0.77–1.10/hr → ~$555–800/mo** per card (24/7);
H100-80GB **~$1.45/hr → ~$1,050/mo**. Figures trace to the fleet decentralised-GPU
hosting report (2026-07-08); Akash pricing is marketplace-dynamic.

| Config | A100 replicas | GPU $/mo (24/7) | LB overhead | Notes |
|---|---|---|---|---|
| **Baseline (today)** | 1 (single lease) | **~$555–800** | $0 (CF Worker) | SPOF — no failover |
| **HA pair, 1 provider** | 2 (count:2, 1 lease) | **~$1,110–1,600** | $0 | intra-provider HA + 2× throughput; no provider-failover |
| **HA pair, 2 providers** ✅ | 2 (1 lease × 2 providers) | **~$1,110–1,600** | $0 | **recommended** — survives a full provider outage |
| **N replicas** | N | **~N × $555–800** | $0 | linear; split across ≥2 providers |
| *In-cluster HAProxy gateway* | + gateway svc | + **~$5–15/mo** (CPU-only) | — | only if not using the CF Worker LB |
| *Warm standby (idle-ish)* | +1 | + one card | — | instant failover; can run a cheaper card |

**Settlement:** USDC-escrow recommended (price-stable, no token trading/KYC) — swap
the pricing block to the axlUSDC IBC denom per the SDL comments. Fund a **dedicated
pilot wallet**, never a treasury key; each lease draws from escrow per block.

- **Pilot (grant-funded):** 1 provider × count 1, ~$555–800/mo → prove parity vs
  astra-01, then add the second provider for HA.
- **Steady HA:** 2 providers, ~$1,100–1,600/mo, the number the **grant budget**
  ([grant package](https://github.com/thebeastagi/AtlasChat)) is sized to cover for 6–12 months.

---

## 6. How AtlasChat repoints (operator steps — human-gated)

No code change is needed to go multi-backend; it's all secrets:

```bash
# 1) (once parity is confirmed AND launch approved) set the pool — comma-separated,
#    each URL INCLUDING /v1. One URL also works (single-backend behavior).
npx wrangler secret put ATLAS_BASE_URLS
#    e.g.  https://<leaseA-host>:<port>/v1, https://<leaseB-host>:<port>/v1

# 2) shared, dedicated, rotatable Bearer injected into every lease's SDL:
npx wrangler secret put ATLAS_API_KEY

# 3) deploy the Worker (LB logic already merged):
npm run cf:deploy
```

To **fail over instantly today** (before Akash is live) the same pool can list the
current GCP tunnel URL alongside an Akash lease — mixing backends is fine as long as
each speaks the OpenAI-compatible surface with the shared Bearer.

**Rollback:** unset `ATLAS_BASE_URLS` (or set it to the single good URL) and
redeploy — the Worker falls back to `ATLAS_BASE_URL` with zero behavior change.

---

## 7. Files

| File | Purpose |
|---|---|
| [`deploy/akash/deploy.yaml`](../deploy/akash/deploy.yaml) | single-replica baseline (unchanged) |
| [`deploy/akash/deploy-scale.yaml`](../deploy/akash/deploy-scale.yaml) | **N-replica** horizontal SDL (`count:` scale knob) |
| [`deploy/akash/deploy-gateway.yaml`](../deploy/akash/deploy-gateway.yaml) | optional in-cluster HAProxy LB + N replicas (non-CF) |
| [`deploy/akash/gateway/haproxy.cfg`](../deploy/akash/gateway/haproxy.cfg) | health-checking LB config for the gateway |
| [`deploy/akash/gateway/Dockerfile`](../deploy/akash/gateway/Dockerfile) | tiny HAProxy gateway image (pin by digest) |
| [`worker/lib/backendPool.ts`](../worker/lib/backendPool.ts) | Worker load balancer: pool, round-robin, breaker, failover |

**Guardrails recap:** no secrets committed; images pinned by digest before any real
deploy; `count`/`ATLAS_BASE_URLS` are the only knobs; every spend step is human-gated.
