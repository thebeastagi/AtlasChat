import { Hono } from "hono";
import type { Env } from "../env";
import { upstreamHeaders, atlasUrl } from "../lib/atlas";
import { asiOneEnabled, asiModel } from "../lib/asione";

export const models = new Hono<{ Bindings: Env }>();

// GET /api/models — model/target card for the UI. Reports the live ATLAS
// endpoint status and the available chat targets (the private ATLAS default +
// the opt-in Agentverse auto-route, when configured). Top-level fields are kept
// for backward compatibility with the original single-model UI.
models.get("/", async (c) => {
  const env = c.env;
  const atlasWeights = "https://huggingface.co/openhubresearch/ATLAS-OLMo-3-32B-Think-v4";

  let atlasLive = false;
  try {
    const res = await fetch(atlasUrl(env, "/models"), { headers: upstreamHeaders(env) });
    atlasLive = res.ok;
  } catch {
    atlasLive = false;
  }

  const agentverseAvailable = asiOneEnabled(env);

  const targets = [
    {
      id: "atlas",
      label: env.ATLAS_MODEL_LABEL,
      kind: "private",
      sovereign: true,
      live: atlasLive,
      openWeights: atlasWeights,
      engine: "ATLAS — pure Rust/CUDA inference (The Beast)",
      note: "Runs on The Beast's own A100. Your chat stays on our stack.",
    },
    {
      id: "agentverse",
      label: "Agentverse (auto-route) — via ASI:One",
      kind: "external",
      sovereign: false,
      live: agentverseAvailable,
      engine: `Fetch.ai ASI:One agentic router (${asiModel(env)}) → Agentverse Chat Protocol`,
      // Surfaced verbatim in the UI as the sovereignty caveat.
      note: "Leaves our stack — routed via ASI:One (third party). Best agent is auto-selected from the Agentverse.",
    },
  ];

  // Back-compat: keep the original ATLAS card at the top level.
  return c.json({
    id: env.ATLAS_MODEL,
    label: env.ATLAS_MODEL_LABEL,
    openWeights: atlasWeights,
    engine: "ATLAS — pure Rust/CUDA inference (The Beast)",
    live: atlasLive,
    targets,
  });
});
