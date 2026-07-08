import type { Message, ModelCard } from "./types";

export interface StreamCallbacks {
  onReasoning: (delta: string) => void; // tokens inside <think>...</think>
  onContent: (delta: string) => void; // visible answer tokens
  onDone: () => void;
  onError: (message: string) => void;
}

// Streams a chat completion from the Worker (/api/chat), which proxies ATLAS.
// Splits the OLMo-3-Think stream into a reasoning channel (<think>) and the
// visible answer channel so the UI can render them separately.
export async function streamChat(
  messages: Pick<Message, "role" | "content">[],
  signal: AbortSignal,
  cb: StreamCallbacks,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
    cb.onError((e as Error).message);
    return;
  }

  if (!res.ok || !res.body) {
    let msg = `HTTP ${res.status}`;
    try {
      const j = (await res.json()) as { message?: string; error?: string };
      msg = j.message || j.error || msg;
    } catch {
      /* ignore */
    }
    cb.onError(msg);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let inThink = false;
  let carry = ""; // holds partial tag boundaries across chunks

  const route = (text: string) => {
    // Split visible vs. <think> content, tolerant of tags spanning chunks.
    let s = carry + text;
    carry = "";
    while (s.length) {
      if (!inThink) {
        const open = s.indexOf("<think>");
        if (open === -1) {
          const safe = keepTail(s, "<think>");
          cb.onContent(s.slice(0, s.length - safe.length));
          carry = safe;
          return;
        }
        cb.onContent(s.slice(0, open));
        s = s.slice(open + 7);
        inThink = true;
      } else {
        const close = s.indexOf("</think>");
        if (close === -1) {
          const safe = keepTail(s, "</think>");
          cb.onReasoning(s.slice(0, s.length - safe.length));
          carry = safe;
          return;
        }
        cb.onReasoning(s.slice(0, close));
        s = s.slice(close + 8);
        inThink = false;
      }
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(":")) continue; // keep-alive comments
        if (!trimmed.startsWith("data:")) continue;
        const data = trimmed.slice(5).trim();
        if (data === "[DONE]") {
          cb.onDone();
          return;
        }
        try {
          const json = JSON.parse(data);
          const delta: string | undefined = json.choices?.[0]?.delta?.content;
          if (delta) route(delta);
        } catch {
          /* skip malformed frame */
        }
      }
    }
    cb.onDone();
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
    cb.onError((e as Error).message);
  }
}

// Keep a trailing substring that could be the start of `tag`, so a tag split
// across two stream chunks is not mis-routed.
function keepTail(s: string, tag: string): string {
  const max = Math.min(tag.length - 1, s.length);
  for (let n = max; n > 0; n--) {
    if (tag.startsWith(s.slice(s.length - n))) return s.slice(s.length - n);
  }
  return "";
}

export async function fetchModelCard(): Promise<ModelCard | null> {
  try {
    const res = await fetch("/api/models");
    if (!res.ok) return null;
    return (await res.json()) as ModelCard;
  } catch {
    return null;
  }
}

export interface Provenance {
  scheme: string;
  model: string;
  sha256: string;
  zkProof: string | null;
  note: string;
}

export async function verifyAnswer(content: string): Promise<Provenance | null> {
  try {
    const res = await fetch("/api/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
    if (!res.ok) return null;
    return (await res.json()) as Provenance;
  } catch {
    return null;
  }
}
