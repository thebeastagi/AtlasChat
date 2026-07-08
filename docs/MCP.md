# AtlasChat — MCP (Model Context Protocol)

AtlasChat supports MCP tool servers so the chat surface can become an agent
cockpit — the direction ATLAS is built for (it ships 28 GraphPalace tools).

## Transport

Cloudflare Workers cannot open raw TCP/stdio connections, so AtlasChat speaks
MCP over the **Streamable HTTP** transport (JSON-RPC 2.0 over HTTPS POST, with
optional SSE responses). Any MCP server reachable over HTTPS works. The client
is dependency-free and lives in [`worker/lib/mcpClient.ts`](../worker/lib/mcpClient.ts);
the registry is [`worker/lib/mcpConfig.ts`](../worker/lib/mcpConfig.ts).

## Enabling servers

1. Register the server in `worker/lib/mcpConfig.ts` (name, label, the **name of
   the secret** holding its URL, and optionally an auth-token secret).
2. Set the secret URL/token with `wrangler secret put`.
3. List the server `name` in the `MCP_ENABLED_SERVERS` var in `wrangler.jsonc`.

The two entries shipped by default:

| name | URL secret | auth secret | what |
|---|---|---|---|
| `atlas-graphpalace` | `MCP_GRAPHPALACE_URL` | `MCP_GRAPHPALACE_TOKEN` | ATLAS GraphPalace memory/tools via the HTTP bridge below. |
| `example-echo` | `MCP_EXAMPLE_URL` | — | Reference entry; point at any Streamable-HTTP MCP server to verify wiring. |

### Example: enable the echo/demo server

```bash
# Run any Streamable-HTTP MCP server and expose it over HTTPS, then:
npx wrangler secret put MCP_EXAMPLE_URL      # e.g. https://mcp.example.com/mcp
# In wrangler.jsonc:  "MCP_ENABLED_SERVERS": "example-echo"
```

Verify:

```bash
curl -s https://<your-worker>/api/mcp/servers | jq
# -> { "servers": [ { "name": "example-echo", "ok": true, "tools": [ ... ] } ] }

curl -s https://<your-worker>/api/mcp/call \
  -H 'content-type: application/json' \
  -d '{"server":"example-echo","tool":"echo","arguments":{"message":"hi"}}' | jq
```

## The ATLAS GraphPalace bridge

ATLAS exposes its MCP tools as JSON-RPC over TCP (`atlas-mcp.service`, port
`8765` on the A100). To reach them from the Worker, front that TCP server with a
tiny Streamable-HTTP shim on the box (a ~30-line adapter that accepts JSON-RPC
POSTs and forwards to the local TCP socket), then expose it over the existing
authenticated tunnel and set:

```bash
npx wrangler secret put MCP_GRAPHPALACE_URL     # https://<tunnel-host>/mcp
npx wrangler secret put MCP_GRAPHPALACE_TOKEN   # bridge bearer
# wrangler.jsonc: "MCP_ENABLED_SERVERS": "atlas-graphpalace"
```

The shim is intentionally out of scope for this reference build (it touches the
A100 service topology, which is gated). The wiring on the AtlasChat side is
complete and tested against any Streamable-HTTP endpoint.

## API surface

- `GET  /api/mcp/servers` — enabled servers + their advertised tools (or per-server error).
- `POST /api/mcp/call` — `{ server, tool, arguments }` → tool result.

## LibreChat-compat

The classic LibreChat path uses `mcpServers` in `librechat.yaml`
([`../librechat-compat/librechat.yaml`](../librechat-compat/librechat.yaml)) with
its native MCP client. AtlasChat's Worker client is the Cloudflare-native
equivalent.
