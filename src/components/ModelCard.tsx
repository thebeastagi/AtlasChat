import type { ModelCard as Card } from "../lib/types";

export function ModelCard({ card }: { card: Card | null }) {
  return (
    <div className="model-card">
      <span className={`dot ${card?.live ? "live" : ""}`} title={card?.live ? "endpoint live" : "endpoint status unknown"} />
      <span>{card?.label ?? "ATLAS · OLMo-3-32B-Think"}</span>
      {card?.openWeights && (
        <span className="badge">
          <a href={card.openWeights} target="_blank" rel="noreferrer">
            open weights ↗
          </a>
        </span>
      )}
    </div>
  );
}
