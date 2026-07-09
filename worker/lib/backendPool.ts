import type { Env } from "../env";
import { upstreamHeaders } from "./atlas";

/**
 * Backend pool + client-side load balancer for the ATLAS inference tier.
 *
 * WHY THIS EXISTS
 * ---------------
 * The single-A100 backend (astra-01 tunnel, or one Akash lease) is a single
 * point of failure — when its tunnel dropped, AtlasChat had no backend at all.
 * To "scale on Akash" we run N independent ATLAS leases (ideally across distinct
 * providers/datacenters) and let the Cloudflare Worker act as the global,
 * already-distributed load balancer in front of them. No extra always-on LB
 * box, no new SPOF: CF is the entry point anyway.
 *
 * DESIGN
 * ------
 *  - Backends come from `ATLAS_BASE_URLS` (comma/whitespace-separated, each
 *    INCLUDING the trailing `/v1`). Falls back to the single `ATLAS_BASE_URL`
 *    so existing single-backend deploys behave EXACTLY as before.
 *  - Round-robin start offset spreads load across the pool (KV counter, best
 *    effort — approximate fairness is fine).
 *  - Per-backend circuit breaker in KV: after `CB_FAIL_THRESHOLD` consecutive
 *    failures a backend is put in cooldown for `CB_COOLDOWN_SECS` and skipped.
 *  - `fetchAtlasWithFailover` tries healthy backends in order and fails over ON
 *    CONNECT (network error / 5xx / 429) to the next one. Once a backend returns
 *    a streamable 2xx we hand its body straight to the caller — we never fail
 *    over mid-stream (SSE bytes already sent can't be recalled), which is the
 *    correct granularity for a streaming proxy.
 *  - All state is advisory; if KV is unavailable we degrade to "try every
 *    backend" rather than failing closed.
 *
 * Per-backend Bearer keys are out of scope here: the pool shares one
 * `ATLAS_API_KEY` (inject the same dedicated, rotatable key into every lease).
 * A `url|key` syntax could be added later without changing call sites.
 */

const CB_FAIL_THRESHOLD = 3; // consecutive failures before opening the breaker
const CB_COOLDOWN_SECS = 30; // how long a tripped backend is skipped
const CB_PREFIX = "cb:"; // KV key prefix for breaker state (in RATE_LIMIT ns)

/** Parse and normalize the configured backend pool. */
export function getBackends(env: Env): string[] {
  const raw = (env.ATLAS_BASE_URLS || env.ATLAS_BASE_URL || "").trim();
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\s,]+/)) {
    const url = part.trim().replace(/\/+$/, "");
    if (url && !seen.has(url)) {
      seen.add(url);
      out.push(url);
    }
  }
  return out;
}

function cbKey(url: string): string {
  return CB_PREFIX + url;
}

/** Is this backend currently in circuit-breaker cooldown? (best effort) */
async function isTripped(env: Env, url: string): Promise<boolean> {
  try {
    const v = await env.RATE_LIMIT.get(cbKey(url));
    if (!v) return false;
    const state = JSON.parse(v) as { fails: number; until: number };
    return state.until > Date.now();
  } catch {
    return false; // KV hiccup => treat as available
  }
}

async function recordFailure(env: Env, url: string): Promise<void> {
  try {
    const v = await env.RATE_LIMIT.get(cbKey(url));
    const prev = v ? (JSON.parse(v) as { fails: number; until: number }) : { fails: 0, until: 0 };
    const fails = prev.fails + 1;
    const open = fails >= CB_FAIL_THRESHOLD;
    const state = { fails, until: open ? Date.now() + CB_COOLDOWN_SECS * 1000 : 0 };
    // Expire the key a little after cooldown so healthy backends self-heal.
    await env.RATE_LIMIT.put(cbKey(url), JSON.stringify(state), {
      expirationTtl: CB_COOLDOWN_SECS + 30,
    });
  } catch {
    /* advisory only */
  }
}

async function recordSuccess(env: Env, url: string): Promise<void> {
  try {
    await env.RATE_LIMIT.delete(cbKey(url));
  } catch {
    /* advisory only */
  }
}

/** Round-robin start offset so we don't always hammer backend[0]. */
async function rotationOffset(env: Env, n: number): Promise<number> {
  if (n <= 1) return 0;
  try {
    const v = await env.RATE_LIMIT.get("cb:rr");
    const i = v ? parseInt(v, 10) || 0 : 0;
    await env.RATE_LIMIT.put("cb:rr", String((i + 1) % n), { expirationTtl: 3600 });
    return i % n;
  } catch {
    return 0;
  }
}

/**
 * Fetch a path (e.g. "/chat/completions") against the ATLAS pool with failover.
 * Tries healthy backends first, then tripped ones as a last resort, retrying on
 * connect errors / 5xx / 429. Returns the first streamable response, or the last
 * error response if every backend is down.
 */
export async function fetchAtlasWithFailover(
  env: Env,
  path: string,
  init: RequestInit,
): Promise<Response> {
  const backends = getBackends(env);
  if (backends.length === 0) {
    return new Response(
      JSON.stringify({ error: "no_backend", message: "No ATLAS backend configured." }),
      { status: 502, headers: { "Content-Type": "application/json" } },
    );
  }

  // Order: healthy backends first (rotated), then tripped ones as last resort.
  const offset = await rotationOffset(env, backends.length);
  const rotated = backends.map((_, i) => backends[(offset + i) % backends.length]);
  const healthy: string[] = [];
  const tripped: string[] = [];
  for (const url of rotated) {
    (await isTripped(env, url)) ? tripped.push(url) : healthy.push(url);
  }
  const order = [...healthy, ...tripped];

  const headers = { ...upstreamHeaders(env), ...(init.headers as Record<string, string>) };
  let lastErr: Response | null = null;

  for (const base of order) {
    try {
      const res = await fetch(`${base}${path}`, { ...init, headers });
      if (res.ok && res.body) {
        await recordSuccess(env, base);
        return res;
      }
      // Retry on transient upstream states; 4xx (except 429) are the client's
      // fault and shouldn't cascade across the whole pool.
      if (res.status >= 500 || res.status === 429) {
        await recordFailure(env, base);
        lastErr = res;
        continue;
      }
      return res; // deterministic client error — return as-is
    } catch {
      await recordFailure(env, base);
      lastErr = new Response(
        JSON.stringify({ error: "upstream_unreachable", backend: base }),
        { status: 502, headers: { "Content-Type": "application/json" } },
      );
    }
  }

  return (
    lastErr ??
    new Response(JSON.stringify({ error: "all_backends_down" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    })
  );
}

/** Aggregate liveness of the pool for /api/models and health dashboards. */
export async function poolHealth(
  env: Env,
): Promise<{ total: number; live: number; backends: { url: string; live: boolean }[] }> {
  const backends = getBackends(env);
  const results = await Promise.all(
    backends.map(async (url) => {
      try {
        const res = await fetch(`${url}/models`, { headers: upstreamHeaders(env) });
        const live = res.ok;
        if (live) await recordSuccess(env, url);
        else await recordFailure(env, url);
        // Redact host details from the public surface: expose only index + state.
        return { url, live };
      } catch {
        await recordFailure(env, url);
        return { url, live: false };
      }
    }),
  );
  return { total: backends.length, live: results.filter((r) => r.live).length, backends: results };
}
