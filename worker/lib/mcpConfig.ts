// AtlasChat MCP server registry (Cloudflare-native).
//
// Cloudflare Workers cannot open raw TCP sockets to arbitrary MCP stdio/TCP
// servers, so AtlasChat speaks MCP over the *Streamable HTTP* transport
// (JSON-RPC 2.0 over HTTP POST, optional SSE). Any MCP server reachable over
// HTTPS works — including ATLAS's own GraphPalace tools once fronted by the
// small HTTP bridge described in docs/MCP.md.
//
// Enable servers by listing their `name` in the MCP_ENABLED_SERVERS var
// (wrangler.jsonc) or the corresponding secret URLs. URLs and tokens live in
// Worker secrets, NEVER in this file.

export interface McpServerConfig {
  name: string;
  label: string;
  /** Name of the Worker secret holding the base URL of the MCP HTTP endpoint. */
  urlSecret: string;
  /** Optional Worker secret holding a Bearer token for the MCP endpoint. */
  authSecret?: string;
  description: string;
}

export const MCP_SERVERS: McpServerConfig[] = [
  {
    name: "atlas-graphpalace",
    label: "ATLAS GraphPalace",
    urlSecret: "MCP_GRAPHPALACE_URL",
    authSecret: "MCP_GRAPHPALACE_TOKEN",
    description:
      "ATLAS's stigmergic memory + 28 GraphPalace tools (A* pathfinding, " +
      "pheromone memory), exposed over the Streamable-HTTP bridge in docs/MCP.md.",
  },
  {
    name: "example-echo",
    label: "Example MCP (echo)",
    urlSecret: "MCP_EXAMPLE_URL",
    description:
      "Reference/demo entry. Point MCP_EXAMPLE_URL at any Streamable-HTTP MCP " +
      "server (e.g. a local `mcp-server-everything`) to verify the wiring.",
  },
];

export function enabledServers(csv: string): McpServerConfig[] {
  const names = csv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (names.length === 0) return [];
  return MCP_SERVERS.filter((s) => names.includes(s.name));
}
