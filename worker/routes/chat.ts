import { Hono } from "hono";
import type { Env } from "../env";
import { buildUpstreamRequest, type ChatRequestBody } from "../lib/atlas";
import { fetchAtlasWithFailover } from "../lib/backendPool";
import { checkRateLimit, clientIp } from "../lib/ratelimit";

export const chat = new Hono<{ Bindings: Env }>();

// POST /api/chat — SSE streaming proxy to ATLAS /v1/chat/completions.
// The Worker injects the origin Bearer (never exposed to the browser), enforces
// the per-IP rate limit, floors max_tokens for the Think model, and streams the
// upstream SSE straight through so the client renders tokens as they arrive.
chat.post("/", async (c) => {
  const env = c.env;
  const ip = clientIp(c.req.raw);

  const rl = await checkRateLimit(env, ip);
  if (!rl.ok) {
    return c.json(
      { error: "rate_limited", message: `Too many requests. Retry in ${rl.resetSecs}s.` },
      429,
      { "Retry-After": String(rl.resetSecs) },
    );
  }

  let body: ChatRequestBody;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "bad_request", message: "Invalid JSON body." }, 400);
  }
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return c.json({ error: "bad_request", message: "messages[] required." }, 400);
  }
  // Input-size cap: bound the prompt so a huge payload can't tie up the single
  // A100 in a multi-minute prefill. ~24k chars ≈ ~6-8k tokens.
  const maxInputChars = parseInt(env.ATLAS_MAX_INPUT_CHARS || "24000", 10) || 24000;
  const totalChars = body.messages.reduce(
    (n, m) => n + (typeof m.content === "string" ? m.content.length : 0),
    0,
  );
  if (totalChars > maxInputChars) {
    return c.json(
      { error: "too_large", message: `Input too large (${totalChars} > ${maxInputChars} chars).` },
      413,
    );
  }

  const upstream = buildUpstreamRequest(env, body, true);

  // Load-balance across the ATLAS pool (multiple Akash leases/providers) with
  // connect-time failover. For a single configured backend this behaves exactly
  // like a direct fetch. Auth Bearer is injected inside the pool client.
  const res = await fetchAtlasWithFailover(env, "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(upstream),
  });

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    return c.json(
      { error: "upstream_error", status: res.status, message: detail.slice(0, 500) },
      502,
    );
  }

  // Pass the SSE stream through unmodified. ATLAS emits `: keep-alive` comments
  // during prefill/think so Cloudflare won't 524 on long 32B reasoning.
  return new Response(res.body, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-RateLimit-Limit": String(rl.limit),
      "X-RateLimit-Remaining": String(rl.remaining),
    },
  });
});
