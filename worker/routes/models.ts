import { Hono } from "hono";
import type { Env } from "../env";
import { poolHealth } from "../lib/backendPool";

export const models = new Hono<{ Bindings: Env }>();

// GET /api/models — model card for the UI. Probes the ATLAS pool and reports
// how many backends are live (scale-out visibility) while always returning a
// card so the UI has something to show even if every backend is down.
models.get("/", async (c) => {
  const env = c.env;
  const card = {
    id: env.ATLAS_MODEL,
    label: env.ATLAS_MODEL_LABEL,
    openWeights: "https://huggingface.co/openhubresearch/ATLAS-OLMo-3-32B-Think-v4",
    engine: "ATLAS — pure Rust/CUDA inference (The Beast)",
    live: false as boolean,
    // Scale-out health: total backends configured and how many answered.
    replicas: { total: 0, live: 0 },
  };
  try {
    const h = await poolHealth(env);
    card.replicas = { total: h.total, live: h.live };
    card.live = h.live > 0;
  } catch {
    card.live = false;
  }
  return c.json(card);
});
