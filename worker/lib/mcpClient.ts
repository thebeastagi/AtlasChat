import type { Env } from "../env";
import type { McpServerConfig } from "./mcpConfig";

// Minimal MCP client over the Streamable HTTP transport (JSON-RPC 2.0).
// This is intentionally dependency-free so it runs on the Workers runtime.
// It implements just enough of the protocol for AtlasChat: initialize +
// tools/list + tools/call. Full spec: https://modelcontextprotocol.io

interface JsonRpcResponse<T = unknown> {
  jsonrpc: "2.0";
  id: number | string;
  result?: T;
  error?: { code: number; message: string; data?: unknown };
}

export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: unknown;
}

function secret(env: Env, name?: string): string | undefined {
  if (!name) return undefined;
  return (env as unknown as Record<string, string | undefined>)[name];
}

async function rpc<T>(
  url: string,
  token: string | undefined,
  method: string,
  params: unknown,
  id: number,
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    // Streamable HTTP servers may respond with JSON or an SSE stream.
    Accept: "application/json, text/event-stream",
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  if (!res.ok) {
    throw new Error(`MCP ${method} failed: HTTP ${res.status}`);
  }

  const ctype = res.headers.get("content-type") || "";
  let payload: JsonRpcResponse<T>;
  if (ctype.includes("text/event-stream")) {
    payload = parseSseJsonRpc<T>(await res.text());
  } else {
    payload = (await res.json()) as JsonRpcResponse<T>;
  }
  if (payload.error) throw new Error(`MCP ${method}: ${payload.error.message}`);
  return payload.result as T;
}

// Pull the last `data:` JSON-RPC frame out of an SSE body.
function parseSseJsonRpc<T>(body: string): JsonRpcResponse<T> {
  const frames = body
    .split("\n")
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trim())
    .filter(Boolean);
  const last = frames[frames.length - 1];
  if (!last) throw new Error("MCP: empty SSE response");
  return JSON.parse(last) as JsonRpcResponse<T>;
}

export async function listTools(env: Env, cfg: McpServerConfig): Promise<McpTool[]> {
  const url = secret(env, cfg.urlSecret);
  if (!url) throw new Error(`MCP server ${cfg.name}: ${cfg.urlSecret} not configured`);
  const token = secret(env, cfg.authSecret);

  // Handshake, then enumerate tools.
  await rpc(url, token, "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "atlaschat", version: "0.1.0" },
  }, 1);
  const result = await rpc<{ tools: McpTool[] }>(url, token, "tools/list", {}, 2);
  return result.tools ?? [];
}

export async function callTool(
  env: Env,
  cfg: McpServerConfig,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const url = secret(env, cfg.urlSecret);
  if (!url) throw new Error(`MCP server ${cfg.name}: ${cfg.urlSecret} not configured`);
  const token = secret(env, cfg.authSecret);
  return rpc(url, token, "tools/call", { name, arguments: args }, 3);
}
