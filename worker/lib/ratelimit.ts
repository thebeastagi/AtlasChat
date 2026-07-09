import type { Env } from "../env";

export interface RateResult {
  ok: boolean;
  remaining: number;
  limit: number;
  resetSecs: number;
}

/**
 * Fixed-window per-IP rate limiter backed by Workers KV.
 *
 * The ATLAS backend is a single A100 that serializes inference, so the edge
 * MUST shed load before it queues the model out. This is a coarse first line of
 * defense; a Durable Object counter (per-session token budget) is the phase-2
 * upgrade documented in docs/ARCHITECTURE.md.
 */
export async function checkRateLimit(env: Env, ip: string): Promise<RateResult> {
  const limit = parseInt(env.RATE_LIMIT_MAX || "30", 10) || 30;
  const windowSecs = parseInt(env.RATE_LIMIT_WINDOW_SECS || "60", 10) || 60;
  const window = Math.floor(Date.now() / 1000 / windowSecs);
  const key = `rl:${ip}:${window}`;

  const current = parseInt((await env.RATE_LIMIT.get(key)) || "0", 10);
  const resetSecs = (window + 1) * windowSecs - Math.floor(Date.now() / 1000);

  if (current >= limit) {
    return { ok: false, remaining: 0, limit, resetSecs };
  }

  // Increment with TTL so stale windows self-expire.
  await env.RATE_LIMIT.put(key, String(current + 1), {
    expirationTtl: windowSecs + 5,
  });

  return { ok: true, remaining: Math.max(0, limit - current - 1), limit, resetSecs };
}

export interface QuotaResult {
  ok: boolean;
  used: number;
  cap: number;
  resetSecs: number;
}

/**
 * Per-IP DAILY quota counter (UTC day) backed by KV. Used to cap usage of the
 * opt-in ASI:One / Agentverse path, which has real per-call cost with a third
 * party. This is a coarse cost guard, not billing — a Durable Object per-user
 * budget is the phase-2 upgrade. `probeOnly` checks without incrementing.
 */
export async function checkDailyQuota(
  env: Env,
  ns: string,
  ip: string,
  cap: number,
  probeOnly = false,
): Promise<QuotaResult> {
  const now = Date.now();
  const day = Math.floor(now / 1000 / 86400);
  const key = `dq:${ns}:${ip}:${day}`;
  const resetSecs = (day + 1) * 86400 - Math.floor(now / 1000);

  const used = parseInt((await env.RATE_LIMIT.get(key)) || "0", 10);
  if (used >= cap) {
    return { ok: false, used, cap, resetSecs };
  }
  if (!probeOnly) {
    await env.RATE_LIMIT.put(key, String(used + 1), { expirationTtl: 86400 + 60 });
  }
  return { ok: true, used: used + (probeOnly ? 0 : 1), cap, resetSecs };
}

export function clientIp(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "0.0.0.0"
  );
}
