// Cloudflare Worker bindings for AtlasChat.
// Secrets (ATLAS_BASE_URL, ATLAS_API_KEY) are injected by `wrangler secret put`
// and are never present in source. Vars come from wrangler.jsonc.

export interface Env {
  // --- Secrets (wrangler secret put) ---
  ATLAS_BASE_URL: string; // e.g. https://atlas.thebeastagi.com/v1
  ATLAS_API_KEY: string; // Bearer for the ATLAS endpoint

  // --- Vars (wrangler.jsonc) ---
  ATLAS_MODEL: string; // "olmo3-32b"
  ATLAS_MODEL_LABEL: string;
  ATLAS_DEFAULT_MAX_TOKENS: string; // ">= 2048" for Think models
  ATLAS_MAX_TOKENS_CEIL?: string; // upper bound (default 4096) — protect A100
  ATLAS_MAX_INPUT_CHARS?: string; // prompt char cap (default 24000)
  RATE_LIMIT_MAX: string;
  RATE_LIMIT_WINDOW_SECS: string;
  MCP_ENABLED_SERVERS: string; // comma-separated names from mcpConfig

  // --- Bindings ---
  ASSETS: Fetcher;
  DB: D1Database;
  RATE_LIMIT: KVNamespace;
}
