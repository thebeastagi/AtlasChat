import { Hono } from "hono";
import type { Env } from "../env";
import { buildUpstreamRequest, upstreamHeaders, atlasUrl, type ChatRequestBody } from "../lib/atlas";
import { asiOneEnabled, asiUrl, asiHeaders, buildAsiRequest } from "../lib/asione";
import { checkRateLimit, checkDailyQuota, clientIp } from "../lib/ratelimit";

export const chat = new Hono<{ Bindings: Env }>();

// POST /api/chat — SSE streaming proxy.
//
// Two backends, selected by body.target:
//   - "atlas" (default): the private OLMo-3-32B-Think on The Beast's own A100.
//     The Worker injects the origin Bearer, floors max_tokens for the Think
//     model (#168 answer-reserve), and streams the upstream SSE straight
//     through. THIS PATH IS UNCHANGED and remains the sovereign default.
//   - "agentverse": opt-in ASI:One `asi1-graph` agentic router — autonomously
//     discovers + calls Agentverse agents over the Chat Protocol. Routes the
//     user's conversation through ASI:One (a THIRD PARTY); clearly labeled in
//     the UI. Bearer injected server-side; per-user daily cost cap enforced.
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
  // A100 in a multi-minute prefill (also bounds ASI:One cost). ~24k chars.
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

  const target = body.target === "agentverse" ? "agentverse" : "atlas";

  // ---- Agentverse (ASI:One) branch ---------------------------------------
  if (target === "agentverse") {
    if (!asiOneEnabled(env)) {
      return c.json(
        { error: "unavailable", message: "Agentverse routing is not configured." },
        503,
      );
    }
    // Per-user daily cost cap on the third-party path.
    const cap = parseInt(env.ASI_ONE_DAILY_CAP || "40", 10) || 40;
    const q = await checkDailyQuota(env, "asi", ip, cap);
    if (!q.ok) {
      return c.json(
        {
          error: "daily_cap",
          message: `Daily Agentverse limit reached (${q.cap}/day). Resets in ${Math.ceil(
            q.resetSecs / 3600,
          )}h. Switch to ATLAS for unlimited private chat.`,
        },
        429,
        { "Retry-After": String(q.resetSecs) },
      );
    }
    const sessionId =
      typeof body.session_id === "string" && body.session_id ? body.session_id : crypto.randomUUID();
    const upstream = buildAsiRequest(env, body);
    return streamProxy({
      url: asiUrl(env, "/chat/completions"),
      headers: asiHeaders(env, sessionId),
      payload: upstream,
      rl,
    });
  }

  // ---- ATLAS (default, unchanged) ----------------------------------------
  const upstream = buildUpstreamRequest(env, body, true);
  return streamProxy({
    url: atlasUrl(env, "/chat/completions"),
    headers: upstreamHeaders(env),
    payload: upstream,
    rl,
  });
});

// Shared SSE proxy: opens the response to the browser IMMEDIATELY with a
// heartbeat comment (TTFB ~ 0, keeps Cloudflare from 524-ing during long think
// phases), THEN kicks off the potentially slow upstream fetch inside the
// stream and pipes its SSE through byte-for-byte.
function streamProxy(opts: {
  url: string;
  headers: HeadersInit;
  payload: unknown;
  rl: { limit: number; remaining: number };
}): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(enc.encode(": connected\n\n"));

      let res: Response;
      try {
        res = await fetch(opts.url, {
          method: "POST",
          headers: opts.headers,
          body: JSON.stringify(opts.payload),
        });
      } catch (e) {
        const msg = (e as Error)?.message || "upstream fetch failed";
        controller.enqueue(enc.encode(`data: ${JSON.stringify({ error: { message: msg } })}\n\n`));
        controller.enqueue(enc.encode("data: [DONE]\n\n"));
        controller.close();
        return;
      }

      if (!res.ok || !res.body) {
        const detail = (await res.text().catch(() => "")).slice(0, 500);
        controller.enqueue(
          enc.encode(
            `data: ${JSON.stringify({ error: { message: `upstream ${res.status}: ${detail}` } })}\n\n`,
          ),
        );
        controller.enqueue(enc.encode("data: [DONE]\n\n"));
        controller.close();
        return;
      }

      const reader = res.body.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          controller.enqueue(value);
        }
      } catch (e) {
        const msg = (e as Error)?.message || "stream interrupted";
        controller.enqueue(enc.encode(`data: ${JSON.stringify({ error: { message: msg } })}\n\n`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-RateLimit-Limit": String(opts.rl.limit),
      "X-RateLimit-Remaining": String(opts.rl.remaining),
    },
  });
}
