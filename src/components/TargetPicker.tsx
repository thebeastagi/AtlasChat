import type { Target } from "../lib/types";

// Backend/target selector. ATLAS (private, on The Beast's own A100) is the
// default; "Agentverse (auto-route)" is opt-in and clearly flagged as leaving
// our stack via a third party (ASI:One). Selecting Agentverse surfaces the
// sovereignty caveat banner (rendered by the parent).
export function TargetPicker({
  targets,
  value,
  onChange,
}: {
  targets: Target[];
  value: string;
  onChange: (id: string) => void;
}) {
  if (!targets.length) return null;
  return (
    <label className="target-picker" title="Choose where your chat is answered">
      <span className="tp-label">Answer with</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Answer with"
      >
        {targets.map((t) => (
          <option key={t.id} value={t.id} disabled={!t.live}>
            {t.label}
            {t.live ? "" : " (unavailable)"}
          </option>
        ))}
      </select>
    </label>
  );
}
