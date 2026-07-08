import type { Env } from "../env";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatRequestBody {
  messages: ChatMessage[];
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  stream?: boolean;
}

/**
 * Build the upstream OpenAI-compatible request for the ATLAS engine.
 *
 * ATLAS serves OLMo-3-*-Think*, which emits reasoning inside <think>...</think>
 * before the visible answer. If max_tokens is too small the whole budget is
 * consumed inside <think> and the visible answer comes back EMPTY (this is the
 * documented #168 answer-reserve bug). We therefore floor max_tokens at the
 * configured default (>= 2048).
 */
export function buildUpstreamRequest(env: Env, body: ChatRequestBody, stream: boolean) {
  const floor = parseInt(env.ATLAS_DEFAULT_MAX_TOKENS || "2048", 10) || 2048;
  const requested = typeof body.max_tokens === "number" ? body.max_tokens : floor;
  const max_tokens = Math.max(requested, floor);

  return {
    model: env.ATLAS_MODEL,
    messages: body.messages,
    temperature: body.temperature ?? 0.7,
    top_p: body.top_p ?? 0.95,
    max_tokens,
    stream,
  };
}

export function upstreamHeaders(env: Env): HeadersInit {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${env.ATLAS_API_KEY}`,
  };
}

export function atlasUrl(env: Env, path: string): string {
  const base = (env.ATLAS_BASE_URL || "").replace(/\/+$/, "");
  return `${base}${path}`;
}
