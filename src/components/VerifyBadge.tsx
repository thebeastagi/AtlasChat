import { useState } from "react";
import { verifyAnswer, type Provenance } from "../lib/api";

// The wedge. "Verify this answer" -> provenance for the response. Today this is
// a content digest + model id (honest placeholder); the ZK-Schnorr proof of
// weight provenance (ATLAS `atlas prove`) is the roadmap upgrade. We never claim
// more than the endpoint actually returns.
export function VerifyBadge({ content }: { content: string }) {
  const [prov, setProv] = useState<Provenance | null>(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    setProv(await verifyAnswer(content));
    setLoading(false);
  };

  return (
    <div className="verify-row">
      <button className="verify-btn" onClick={run} disabled={loading}>
        {loading ? "…" : "🛡 Verify this answer"}
      </button>
      {prov && (
        <span className="verify-out">
          <span className="ok">{prov.model}</span> · sha256 {prov.sha256.slice(0, 12)}…
          {prov.zkProof ? " · ZK ✓" : " · proof: roadmap"}
        </span>
      )}
    </div>
  );
}
