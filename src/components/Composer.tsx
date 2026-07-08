import { useRef, type FormEvent, type KeyboardEvent } from "react";

export function Composer({
  onSend,
  onStop,
  busy,
}: {
  onSend: (text: string) => void;
  onStop: () => void;
  busy: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const el = ref.current;
    if (!el) return;
    const text = el.value.trim();
    if (!text || busy) return;
    onSend(text);
    el.value = "";
    el.style.height = "auto";
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const autoGrow = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 200) + "px";
  };

  return (
    <div className="composer">
      <div className="composer-inner">
        <form onSubmit={submit}>
          <textarea
            ref={ref}
            rows={1}
            placeholder="Message AtlasChat…"
            onKeyDown={onKey}
            onInput={autoGrow}
          />
          {busy ? (
            <button type="button" className="stop" onClick={onStop}>
              Stop
            </button>
          ) : (
            <button type="submit" className="send" aria-label="Send">
              ↑
            </button>
          )}
        </form>
        <div className="hint">
          AtlasChat runs OLMo-3-32B-Think on The Beast's own Rust/CUDA stack. Answers may be wrong — verify what matters.
        </div>
      </div>
    </div>
  );
}
