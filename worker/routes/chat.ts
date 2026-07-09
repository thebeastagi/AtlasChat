import { Hono } from "hono";
import type { Env } from "../env";
import { buildUpstreamRequest, upstreamHeaders, atlasUrl, type ChatRequestBody } from "../lib/atlas";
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

  // Perceived-latency fix: open the SSE response to the browser IMMEDIATELY with
  // a heartbeat comment, THEN kick off the (potentially slow-to-first-byte)
  // upstream fetch inside the stream. This guarantees the client's fetch
  // resolves and the "connecting/thinking" UI shows instantly instead of hanging
  // on a blank await while the single A100 dequeues + prefills. Heartbeat comment
  // frames (`:` lines) are ignored by the SSE parser and also keep Cloudflare
  // from 524-ing during the long 32B think phase.
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // 1) Flush an instant heartbeat so TTFB ≈ 0 (no buffering, no wait).
      controller.enqueue(enc.encode(": connected\n\n"));

      let res: Response;
      try {
        res = await fetch(atlasUrl(env, "/chat/completions"), {
          method: "POST",
          headers: upstreamHeaders(env),
          body: JSON.stringify(upstream),
        });
      } catch (e) {
        const msg = (e as Error)?.message || "upstream fetch failed";
        controller.enqueue(
          enc.encode(`data: ${JSON.stringify({ error: { message: msg } })}\n\n`),
        );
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

      // 2) Pipe the upstream SSE straight through. ATLAS streams live
      // `delta.reasoning` tokens during think + `delta.content` for the answer.
      const reader = res.body.getReader();
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          controller.enqueue(value);
        }
      } catch (e) {
        const msg = (e as Error)?.message || "stream interrupted";
        controller.enqueue(
          enc.encode(`data: ${JSON.stringify({ error: { message: msg } })}\n\n`),
        );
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
      "X-RateLimit-Limit": String(rl.limit),
      "X-RateLimit-Remaining": String(rl.remaining),
    },
  });
});
