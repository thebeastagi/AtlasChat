// Cloudflare Worker bindings for AtlasChat.
// Secrets (ATLAS_BASE_URL, ATLAS_API_KEY) are injected by `wrangler secret put`
// and are never present in source. Vars come from wrangler.jsonc.

export interface Env {
  // --- Secrets (wrangler secret put) ---
  ATLAS_BASE_URL: string; // e.g. https://atlas.thebeastagi.com/v1
  ATLAS_API_KEY: string; // Bearer for the ATLAS endpoint
  // ASI:One (Fetch.ai) — powers the opt-in "Agentverse (auto-route)" target.
  // Server-side only; NEVER exposed to the browser. Optional: if unset the
  // Agentverse target is simply unavailable and ATLAS stays the only backend.
  ASI_ONE_API_KEY?: string; // Bearer for https://api.asi1.ai/v1
  AGENTVERSE_API_KEY?: string; // Bearer for agentverse.ai search API

  // --- Vars (wrangler.jsonc) ---
  ATLAS_MODEL: string; // "olmo3-32b"
  ATLAS_MODEL_LABEL: string;
  ATLAS_DEFAULT_MAX_TOKENS: string; // ">= 2048" for Think models
  ATLAS_MAX_TOKENS_CEIL?: string; // upper bound (default 4096) — protect A100
  ATLAS_MAX_INPUT_CHARS?: string; // prompt char cap (default 24000)
  RATE_LIMIT_MAX: string;
  RATE_LIMIT_WINDOW_SECS: string;
  MCP_ENABLED_SERVERS: string; // comma-separated names from mcpConfig
  // ASI:One / Agentverse config (non-secret).
  ASI_ONE_BASE_URL?: string; // default https://api.asi1.ai/v1
  ASI_ONE_MODEL?: string; // agentic router model, default "asi1-graph"
  ASI_ONE_DAILY_CAP?: string; // per-user daily message cap on the ASI path (default 40)
  AGENTVERSE_CHAT_PROTOCOL_DIGEST?: string; // filter search to chat-capable agents

  // --- Bindings ---
  ASSETS: Fetcher;
  DB: D1Database;
  RATE_LIMIT: KVNamespace;
}
