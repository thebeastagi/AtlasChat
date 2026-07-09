# Akash Deployment — ATLAS inference backend for AtlasChat

Deploy the **W4-quantised OLMo-3-32B-Think ATLAS engine** (our own Rust/CUDA
serving binary) as a persistent, OpenAI-compatible endpoint on the
[Akash Network](https://akash.network/) — a decentralised, crypto-settled GPU
marketplace — and point the AtlasChat Cloudflare Worker at it.

> ⚠️ **This is scaffolding + a runbook, not authorization to deploy.**
> A real `akash tx deployment create` moves funds out of an escrow wallet and is
> **gated on Robin funding a pilot wallet** (see §Funding gate). Nothing here
> spends money on its own, and the A100 (`astra-01`) is not exposed by this doc.

## Why Akash

From the fleet's decentralised-GPU hosting evaluation (11 networks, web-verified,
2026-07-08), Akash was the **#1 recommendation** because it is the only network
that satisfies every hard requirement for a public "people's model" endpoint:

- **Runs our *exact* container with an exposed port** via SDL — not a fixed menu
  of models. Our Rust/CUDA engine ships as-is.
- **Persistent LLM endpoints today** (Akash's own vLLM guide + the AkashML
  managed inference layer prove production LLM serving on the network).
- **A100-80GB / H100 capacity** — a single 80 GB card serves W4 32B comfortably.
- **On-chain settlement in AKT or USDC, no KYC** — the truest "people's model"
  hosting ethos.
- **Cheapest control-plane** of the decentralised set.

Trade-off: Akash is **raw compute** — no managed SLA/load-balancer/failover. For
a public endpoint we mitigate by filtering bids to **reserved / audited
datacenter-tier providers** and adding our own health-check + a warm standby.

## Architecture

```
  Browser ── HTTPS ──► Cloudflare Worker (AtlasChat BFF) ── HTTPS ──► Akash lease
                        /api/chat  SSE passthrough                    ATLAS engine
                        + Bearer injection                            olmo3-32b (W4)
                        + per-IP rate-limit                           A100-80GB
```

The Worker keeps the origin Bearer server-side, floors `max_tokens`, and rate
limits — identical to the current astra-01 tunnel setup, just repointed at the
Akash lease URL via the `ATLAS_BASE_URL` secret. **No engine change** is needed.

> **Scale-out:** the single-lease diagram above is the baseline. For a
> resilient, horizontally-scalable tier (multiple leases/providers behind the
> Worker load balancer, health checks, failover, autoscale, cost model at
> 1/2/N replicas), see **[`docs/AKASH_SCALE.md`](../../docs/AKASH_SCALE.md)** +
> the `deploy-scale.yaml` / `deploy-gateway.yaml` manifests. The Worker becomes
> the load balancer via the `ATLAS_BASE_URLS` pool secret — still no engine change.

## Cost (indicative — re-verify live at deploy)

Figures trace to the source hosting report; Akash pricing is a marketplace-driven
target and must be re-checked at deploy time.

| Card | Indicative $/hr | ~Monthly (24/7) |
|---|---|---|
| A100-80GB | ~$0.77–1.10/hr | **~$555–800/mo** |
| H100-80GB | ~$1.45/hr | **~$1,050/mo** |

**Pilot budget:** seed **~$1,000–1,500** in escrow for a 1-month A100 pilot plus
buffer. Nothing is spent until Robin says go.

Parallel funding note: an **ASI Alliance grant** is being pursued (by the fleet
engineer, separately) to offset pilot + sustained hosting — leading with the
**Fetch.ai Startup Accelerator**, with **SingularityNET Deep Funding** as the
secondary milestone-cash path. (The earlier "Fetch × Questbook" premise was a
mix-up — no such dashboard exists; see the grant package in `/shared/research/`.)
The pilot does not block on grant funding.

## Prerequisites

- The Akash provider/tenant CLI (`provider-services`, formerly `akash`), or the
  no-CLI [Akash Console](https://console.akash.network/).
- A funded **Cosmos/Keplr wallet** (the escrow account) — AKT for gas, plus your
  chosen lease currency (USDC recommended, or AKT).
- Our ATLAS W4 serving image published to a registry and **pinned by digest**.

## Runbook

### 0. Install the CLI

```bash
# provider-services is the current Akash tenant/provider CLI
curl -sSfL https://raw.githubusercontent.com/akash-network/provider/main/install.sh | bash
export AKASH_NODE="https://rpc.akashnet.net:443"
export AKASH_CHAIN_ID="akashnet-2"
export AKASH_KEYRING_BACKEND="os"
```

### 1. Wallet + fund escrow

```bash
# Create (or import) the dedicated pilot wallet — NEVER a main treasury key.
provider-services keys add atlas-pilot
export AKASH_ACCOUNT_ADDRESS=$(provider-services keys show atlas-pilot -a)

# Fund it off-chain: send AKT (gas) and your lease currency (USDC or AKT) to
# $AKASH_ACCOUNT_ADDRESS. USDC is recommended (price-stable, no token trading).
# Verify balance:
provider-services query bank balances "$AKASH_ACCOUNT_ADDRESS"
```

### 2. Pin the image, then create the deployment

Edit [`deploy.yaml`](./deploy.yaml): replace the `image:` placeholder with the
**pinned digest** of our published ATLAS engine image, and (if paying USDC) swap
the pricing block to the axlUSDC IBC denom per the inline comments.

```bash
provider-services tx deployment create deploy.yaml --from atlas-pilot \
  --node "$AKASH_NODE" --chain-id "$AKASH_CHAIN_ID" --gas auto --gas-adjustment 1.3
```

This opens an escrow and publishes an order; providers bid.

### 3. Pick a provider, create the lease

```bash
# Inspect bids (prefer reserved/audited datacenter-tier providers, not the
# cheapest preemptible one, for a public endpoint):
provider-services query market bid list --owner "$AKASH_ACCOUNT_ADDRESS" --state open

# Accept a chosen provider's bid → lease:
provider-services tx market lease create \
  --dseq <DSEQ> --gseq 1 --oseq 1 --provider <PROVIDER_ADDRESS> \
  --from atlas-pilot --node "$AKASH_NODE" --chain-id "$AKASH_CHAIN_ID"
```

### 4. Send the manifest (starts the container)

```bash
provider-services send-manifest deploy.yaml \
  --dseq <DSEQ> --provider <PROVIDER_ADDRESS> --from atlas-pilot
```

### 5. Get the endpoint + verify

```bash
# Lease status returns the provider-assigned host:port for the exposed 8080.
provider-services lease-status --dseq <DSEQ> --provider <PROVIDER_ADDRESS> --from atlas-pilot

# Smoke-test the OpenAI-compatible surface (use the dedicated Bearer you injected):
curl -sS https://<LEASE_HOST>:<PORT>/v1/models -H "Authorization: Bearer $ATLAS_API_KEY"
```

### 6. Benchmark before cutting traffic

Do **not** repoint AtlasChat until the Akash lease meets the astra-01 baseline.
Point the existing prefill/latency harness at the lease URL and compare **TTFT,
tokens/s, and streaming stability**. Only then set the Worker secret:

```bash
# In the AtlasChat repo root, once parity is confirmed AND launch is approved:
npx wrangler secret put ATLAS_BASE_URL   # https://<LEASE_HOST>:<PORT>/v1
npx wrangler secret put ATLAS_API_KEY    # the dedicated Akash Bearer
```

### 7. Teardown (stop billing)

```bash
provider-services tx deployment close --dseq <DSEQ> --from atlas-pilot \
  --node "$AKASH_NODE" --chain-id "$AKASH_CHAIN_ID"
```

## Secrets — important

Akash **manifests (including SDL `env`) are visible to the leased provider.**
Therefore:

- **Never** put a shared or production Bearer in `deploy.yaml`. Inject a
  **dedicated, rotatable** `ATLAS_API_KEY` for the Akash lease only, and rotate
  it on teardown.
- Wallet mnemonics / keys live **only** in the local keyring — never in the repo,
  the SDL, or any commit.
- No registry credentials are committed here; authenticate the CLI/registry pull
  locally at deploy time.

## Funding gate — what Robin must approve

Nothing below is done without explicit approval:

1. **Fund the pilot wallet** (~$1,000–1,500 for a 1-month A100 pilot + buffer).
2. **Lease currency:** USDC (recommended, price-stable, no KYC) vs AKT.
3. **Wallet custody:** who holds the dedicated Cosmos/Keplr pilot wallet.
4. **Go-live approval:** exposing a public endpoint (and, separately, binding it
   into AtlasChat's `ATLAS_BASE_URL`).

## Source

Hosting evaluation & cost basis: the fleet's decentralised-GPU hosting report
(2026-07-08, 11 networks, web-verified). Pricing is marketplace-dynamic —
re-verify live at deploy time.
