# LibreChat-compat

Issue [#8](https://github.com/web3guru888/ATLAS/issues/8) originally scoped
"a fork of LibreChat that uses the Atlas model and MCP." The primary deliverable
in this repo is a **Cloudflare-native** app (see the root README) because Robin
asked for a full-stack CF port rather than a Node/Mongo fork. This directory
keeps the literal LibreChat path available too.

## Use it with a real LibreChat deployment

1. Deploy LibreChat normally (Docker compose per their docs).
2. Copy [`librechat.yaml`](./librechat.yaml) into the LibreChat root as
   `librechat.yaml`.
3. In LibreChat's `.env`, set (never commit real values):
   ```
   ATLAS_BASE_URL=https://atlas.thebeastagi.com/v1   # or http://host:8080/v1
   ATLAS_API_KEY=<the ATLAS bearer key>
   MCP_EXAMPLE_URL=<optional streamable-http MCP server>
   MCP_GRAPHPALACE_URL=<optional ATLAS GraphPalace bridge>
   MCP_GRAPHPALACE_TOKEN=<bridge bearer>
   ```
4. Restart LibreChat. "ATLAS" appears as a custom endpoint serving `olmo3-32b`,
   and the configured MCP servers become available as tools.

That's it — LibreChat needs **zero source changes** to talk to ATLAS; the model
and MCP wiring are entirely config.
