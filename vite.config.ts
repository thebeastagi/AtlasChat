import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The SPA builds to dist/client, which the Worker serves via the ASSETS binding
// (see wrangler.jsonc). During `vite dev`, /api/* is proxied to a local
// `wrangler dev` instance on :8787 so the full stack runs locally.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist/client",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
      },
    },
  },
});
