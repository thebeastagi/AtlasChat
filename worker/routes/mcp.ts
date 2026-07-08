import { Hono } from "hono";
import type { Env } from "../env";
import { enabledServers } from "../lib/mcpConfig";
import { listTools, callTool } from "../lib/mcpClient";

export const mcp = new Hono<{ Bindings: Env }>();

// GET /api/mcp/servers — which MCP servers are enabled + their advertised tools.
mcp.get("/servers", async (c) => {
  const servers = enabledServers(c.env.MCP_ENABLED_SERVERS || "");
  const out = [];
  for (const s of servers) {
    try {
      const tools = await listTools(c.env, s);
      out.push({ name: s.name, label: s.label, description: s.description, ok: true, tools });
    } catch (e) {
      out.push({
        name: s.name,
        label: s.label,
        description: s.description,
        ok: false,
        error: (e as Error).message,
        tools: [],
      });
    }
  }
  return c.json({ servers: out });
});

interface CallBody {
  server: string;
  tool: string;
  arguments?: Record<string, unknown>;
}

// POST /api/mcp/call — invoke a tool on an enabled MCP server.
mcp.post("/call", async (c) => {
  const body = (await c.req.json()) as CallBody;
  const servers = enabledServers(c.env.MCP_ENABLED_SERVERS || "");
  const cfg = servers.find((s) => s.name === body.server);
  if (!cfg) return c.json({ error: "server_not_enabled" }, 400);
  try {
    const result = await callTool(c.env, cfg, body.tool, body.arguments ?? {});
    return c.json({ ok: true, result });
  } catch (e) {
    return c.json({ ok: false, error: (e as Error).message }, 502);
  }
});
