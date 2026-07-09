import { useEffect, useRef, useState } from "react";

// Immediate activity indicator shown from the instant the user hits send until
// the first visible answer token arrives. The 32B model does a long hidden
// "think" pass on a single A100, so without this the UI looks frozen. We surface
// an elapsed-time counter + animated dots so there is NEVER a blank, dead wait —
// and the phase label flips from "Connecting" to "Thinking" as soon as the first
// live reasoning token streams in.
export function StreamStatus({ phase }: { phase: "connecting" | "thinking" }) {
  const start = useRef<number>(Date.now());
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setElapsed((Date.now() - start.current) / 1000);
    }, 100);
    return () => clearInterval(id);
  }, []);

  const label = phase === "connecting" ? "Connecting" : "Thinking";
  return (
    <div className="stream-status" role="status" aria-live="polite">
      <span className="dots" aria-hidden="true">
        <i></i>
        <i></i>
        <i></i>
      </span>
      <span className="label">
        {label}
        <span className="ellipsis" aria-hidden="true">
          …
        </span>
      </span>
      <span className="elapsed">{elapsed.toFixed(1)}s</span>
    </div>
  );
}
