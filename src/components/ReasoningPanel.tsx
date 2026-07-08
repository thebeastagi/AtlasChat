// Collapsible reasoning trace. OLMo-3-*Think* emits its chain-of-thought
// natively; AtlasChat surfaces it as a first-class, collapsible element instead
// of hiding it (reasoning transparency is a product feature, not a side effect).
export function ReasoningPanel({ text, streaming }: { text: string; streaming: boolean }) {
  if (!text.trim()) return null;
  return (
    <details className="reasoning" open={streaming}>
      <summary>{streaming ? "Thinking…" : "Reasoning trace"}</summary>
      <div className="content">{text}</div>
    </details>
  );
}
