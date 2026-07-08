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

export function clientIp(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "0.0.0.0"
  );
}
