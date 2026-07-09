import { useState } from "react";

interface DirAgent {
  name: string;
  address: string;
  blurb: string;
  interactions: number;
}

// Read-only directory of chat-capable Agentverse agents. Discovery aid: pick an
// agent to seed a directed prompt for the Agentverse auto-route (the ASI:One
// router selects the best agent; naming one steers it). Actual chat still goes
// through the opt-in Agentverse target.
export function AgentDirectory({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (agent: DirAgent) => void;
}) {
  const [q, setQ] = useState("");
  const [agents, setAgents] = useState<DirAgent[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const search = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/agents/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(j.message || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { agents: DirAgent[] };
      setAgents(data.agents || []);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <strong>Agentverse directory</strong>
          <button className="drawer-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="drawer-note">
          Chat-capable agents on Fetch.ai's Agentverse. Answers route via ASI:One
          (third party) — leaves our stack.
        </p>
        <form
          className="drawer-search"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search agents (e.g. bitcoin price, weather)…"
          />
          <button type="submit" disabled={busy}>
            {busy ? "…" : "Search"}
          </button>
        </form>
        {err && <div className="err">⚠ {err}</div>}
        <div className="drawer-list">
          {agents.map((a) => (
            <button key={a.address} className="agent-row" onClick={() => onPick(a)}>
              <div className="agent-name">{a.name}</div>
              <div className="agent-blurb">{a.blurb || "(no description)"}</div>
              <div className="agent-addr">{a.address.slice(0, 24)}…</div>
            </button>
          ))}
          {!busy && !agents.length && !err && (
            <div className="drawer-empty">Search to discover agents.</div>
          )}
        </div>
      </div>
    </div>
  );
}
