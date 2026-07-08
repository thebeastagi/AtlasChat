import { Hono } from "hono";
import type { Env } from "../env";
import { upstreamHeaders, atlasUrl } from "../lib/atlas";

export const models = new Hono<{ Bindings: Env }>();

// GET /api/models — model card for the UI. Tries the live ATLAS /v1/models and
// falls back to the configured label so the UI always has something to show.
models.get("/", async (c) => {
  const env = c.env;
  const card = {
    id: env.ATLAS_MODEL,
    label: env.ATLAS_MODEL_LABEL,
    openWeights: "https://huggingface.co/openhubresearch/ATLAS-OLMo-3-32B-Think-v4",
    engine: "ATLAS — pure Rust/CUDA inference (The Beast)",
    live: false as boolean,
  };
  try {
    const res = await fetch(atlasUrl(env, "/models"), { headers: upstreamHeaders(env) });
    card.live = res.ok;
  } catch {
    card.live = false;
  }
  return c.json(card);
});
