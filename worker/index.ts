import { Hono } from "hono";
import type { Env } from "./env";
import { chat } from "./routes/chat";
import { models } from "./routes/models";
import { agents } from "./routes/agents";
import { conversations } from "./routes/conversations";
import { mcp } from "./routes/mcp";
import { verify } from "./routes/verify";

// AtlasChat Worker — single entrypoint. Serves the built SPA via the ASSETS
// binding (SPA fallback in wrangler.jsonc) and mounts the JSON/SSE API under
// /api. This is the whole backend: no origin server, no Node process.
const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", (c) => c.json({ ok: true, service: "atlaschat", ts: Date.now() }));
app.route("/api/chat", chat);
app.route("/api/models", models);
app.route("/api/agents", agents);
app.route("/api/conversations", conversations);
app.route("/api/mcp", mcp);
app.route("/api/verify", verify);

// Unknown API routes must return a real 404 JSON, not the SPA HTML. Without
// this, the catch-all below would serve index.html (HTTP 200) for e.g.
// /api/typo, which breaks clients that branch on res.ok / content-type.
app.all("/api/*", (c) =>
  c.json({ error: "not_found", message: `No such API route: ${c.req.path}` }, 404),
);

// Anything else -> static assets (SPA). ASSETS handles not-found -> index.html.
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
