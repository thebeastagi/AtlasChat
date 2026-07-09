import type { Env } from "../env";
import type { ChatRequestBody } from "./atlas";

// ASI:One (Fetch.ai) agentic router integration — the "Agentverse (auto-route)"
// target. The `asi1-graph` model autonomously searches the Agentverse Almanac
// for capable agents, speaks the Agent Chat Protocol to them, and streams back
// a composed answer. We proxy to it server-side (Bearer never reaches the
// browser) so users can "chat with the whole Agentverse" without our Worker
// holding a uAgents mailbox.
//
// SOVEREIGNTY NOTE: this path routes the user's conversation through ASI:One, a
// THIRD PARTY. It is opt-in and clearly labeled in the UI. ATLAS (OLMo-3-32B on
// The Beast's own silicon) remains the private, sovereign default.

export const DEFAULT_ASI_MODEL = "asi1-graph";
export const DEFAULT_ASI_BASE_URL = "https://api.asi1.ai/v1";

export function asiOneEnabled(env: Env): boolean {
  return !!(env.ASI_ONE_API_KEY && env.ASI_ONE_API_KEY.length > 0);
}

export function asiModel(env: Env): string {
  return env.ASI_ONE_MODEL || DEFAULT_ASI_MODEL;
}

export function asiUrl(env: Env, path: string): string {
  const base = (env.ASI_ONE_BASE_URL || DEFAULT_ASI_BASE_URL).replace(/\/+$/, "");
  return `${base}${path}`;
}

// Headers for the ASI:One call. `x-session-id` ties multi-step agent workflows
// to one AtlasChat conversation (agentic models require it). Injected
// server-side; the browser never sees the ASI:One key.
export function asiHeaders(env: Env, sessionId: string): HeadersInit {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${env.ASI_ONE_API_KEY}`,
    "x-session-id": sessionId,
  };
}

// asi1-graph requires streaming; standard OpenAI chat body otherwise.
export function buildAsiRequest(env: Env, body: ChatRequestBody) {
  return {
    model: asiModel(env),
    messages: body.messages,
    stream: true,
  };
}
