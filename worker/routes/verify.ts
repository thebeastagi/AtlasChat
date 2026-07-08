import { Hono } from "hono";
import type { Env } from "../env";

export const verify = new Hono<{ Bindings: Env }>();

// POST /api/verify — provenance for an answer.
//
// ROADMAP WEDGE (not a live guarantee yet). The differentiator vs. every closed
// chat app is a checkable answer: "did the model you claim actually produce
// this, unmodified?" ATLAS ships a native ZK-Schnorr proof chain (`atlas prove`)
// that is intended to back this endpoint once the fleet-internal `prove` HTTP
// shim is exposed over the tunnel (see docs/ARCHITECTURE.md).
//
// TODAY this returns a deterministic content digest + model id so the UI can
// render the "Verify this answer" badge honestly: it commits to WHAT was said
// and WHICH model id claims it. It does NOT yet return a cryptographic proof
// that the ATLAS weights produced it — that is the phase-3 upgrade. No
// unverified claims are made to the user; the badge is labeled "provenance
// (digest)" until the Schnorr proof is wired.
verify.post("/", async (c) => {
  const { content } = (await c.req.json()) as { content?: string };
  if (typeof content !== "string" || content.length === 0) {
    return c.json({ error: "bad_request", message: "content required" }, 400);
  }
  const enc = new TextEncoder().encode(content);
  const digestBuf = await crypto.subtle.digest("SHA-256", enc);
  const digest = [...new Uint8Array(digestBuf)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return c.json({
    scheme: "provenance-digest",
    model: c.env.ATLAS_MODEL,
    sha256: digest,
    zkProof: null, // populated when the `atlas prove` shim lands (roadmap)
    note:
      "Content digest + model id. ZK-Schnorr proof of weight provenance is on " +
      "the roadmap (ATLAS `atlas prove`); this endpoint is the honest placeholder.",
  });
});
