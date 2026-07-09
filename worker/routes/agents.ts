import { Hono } from "hono";
import type { Env } from "../env";
import { checkRateLimit, clientIp } from "../lib/ratelimit";

export const agents = new Hono<{ Bindings: Env }>();

// The Agent Chat Protocol on-chain digest. Filtering the Agentverse search by
// this ensures the directory only lists agents you can actually *chat* with.
const CHAT_PROTOCOL_DIGEST =
  "proto:30a801ed3a83f9a0ff0a9f1e6fe958cb91da1fc2218b153df7b6cbf87bd33d62";

interface AgentverseAgent {
  name?: string;
  address?: string;
  readme?: string;
  description?: string;
  domain?: string;
  status?: string;
  total_interactions?: number;
}

// GET /api/agents/search?q=... — read-only directory of chat-capable Agentverse
// agents (name, address, blurb). Powers the "Agent directory" drawer. The
// AGENTVERSE_API_KEY is injected server-side; the browser never sees it. This
// is discovery only — actual chat goes through the ASI:One agentic router.
agents.get("/search", async (c) => {
  const env = c.env;

  if (!env.AGENTVERSE_API_KEY) {
    return c.json({ error: "unavailable", message: "Agent search is not configured." }, 503);
  }

  // Reuse the per-IP rate limiter to protect the upstream search API.
  const rl = await checkRateLimit(env, clientIp(c.req.raw));
  if (!rl.ok) {
    return c.json(
      { error: "rate_limited", message: `Too many requests. Retry in ${rl.resetSecs}s.` },
      429,
      { "Retry-After": String(rl.resetSecs) },
    );
  }

  const q = (c.req.query("q") || "").slice(0, 200);
  const digest = env.AGENTVERSE_CHAT_PROTOCOL_DIGEST || CHAT_PROTOCOL_DIGEST;

  let res: Response;
  try {
    res = await fetch("https://agentverse.ai/v1/search/agents", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.AGENTVERSE_API_KEY}`,
      },
      body: JSON.stringify({
        search_text: q,
        filters: { protocol_digest: [digest] },
        sort: "relevancy",
        limit: 12,
      }),
    });
  } catch (e) {
    return c.json({ error: "upstream", message: (e as Error).message }, 502);
  }

  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    return c.json({ error: "upstream", message: `search ${res.status}: ${detail}` }, 502);
  }

  const data = (await res.json().catch(() => ({}))) as { agents?: AgentverseAgent[]; total?: number };
  const list = (data.agents || []).map((a) => {
    const blurb = (a.readme || a.description || "")
      .replace(/[#*`>_]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180);
    return {
      name: a.name || "(unnamed agent)",
      address: a.address || "",
      blurb,
      interactions: a.total_interactions ?? 0,
    };
  });

  return c.json({ query: q, total: data.total ?? list.length, agents: list });
});
