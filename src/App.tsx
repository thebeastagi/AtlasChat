import { useCallback, useEffect, useRef, useState } from "react";
import { Sidebar } from "./components/Sidebar";
import { Message } from "./components/Message";
import { Composer } from "./components/Composer";
import { ModelCard } from "./components/ModelCard";
import { TargetPicker } from "./components/TargetPicker";
import { AgentDirectory } from "./components/AgentDirectory";
import { streamChat, fetchModelCard } from "./lib/api";
import {
  listConversations,
  saveConversation,
  deleteConversation as delConv,
} from "./lib/store";
import {
  uuid,
  type Conversation,
  type Message as Msg,
  type ModelCard as Card,
  type Target,
} from "./lib/types";

const SUGGESTIONS = [
  "Explain how AWQ 4-bit quantization works.",
  "Write a Rust function that streams SSE.",
  "What makes an inference stack verifiable?",
];

function newConversation(model: string): Conversation {
  const now = Date.now();
  return { id: uuid(), title: "New chat", model, created_at: now, updated_at: now, messages: [] };
}

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [targets, setTargets] = useState<Target[]>([]);
  const [target, setTarget] = useState<string>("atlas");
  const [dirOpen, setDirOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [seed, setSeed] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);

  const active = conversations.find((c) => c.id === activeId) ?? null;
  const activeTarget = targets.find((t) => t.id === target) ?? null;

  useEffect(() => {
    fetchModelCard().then((c) => {
      setCard(c);
      if (c?.targets?.length) setTargets(c.targets);
    });
    listConversations().then((list) => {
      setConversations(list);
      if (list.length) setActiveId(list[0].id);
    });
  }, []);

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [active?.messages]);

  const persist = useCallback((conv: Conversation) => {
    setConversations((prev) => {
      const others = prev.filter((c) => c.id !== conv.id);
      return [conv, ...others].sort((a, b) => b.updated_at - a.updated_at);
    });
    void saveConversation(conv);
  }, []);

  const startNew = useCallback(() => {
    const conv = newConversation(card?.id ?? "olmo3-32b");
    setActiveId(conv.id);
    setConversations((prev) => [conv, ...prev]);
  }, [card]);

  const removeConv = useCallback(
    (id: string) => {
      void delConv(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setActiveId((cur) => (cur === id ? null : cur));
    },
    [],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setBusy(false);
  }, []);

  // Shared streaming runner: appends a fresh assistant message to `baseConv`
  // and streams into it. Used by both send() and regenerate().
  const runAssistant = useCallback(
    async (baseConv: Conversation, historyForModel: Pick<Msg, "role" | "content">[]) => {
      setError(null);
      const assistant: Msg = {
        id: uuid(),
        role: "assistant",
        content: "",
        reasoning: "",
        target,
        created_at: Date.now(),
      };
      let conv: Conversation = {
        ...baseConv,
        target,
        updated_at: Date.now(),
        messages: [...baseConv.messages, assistant],
      };
      persist(conv);

      setBusy(true);
      const ac = new AbortController();
      abortRef.current = ac;

      const update = (patch: Partial<Msg>) => {
        conv = {
          ...conv,
          updated_at: Date.now(),
          messages: conv.messages.map((m) =>
            m.id === assistant.id
              ? {
                  ...m,
                  content: patch.content !== undefined ? m.content + patch.content : m.content,
                  reasoning:
                    patch.reasoning !== undefined ? (m.reasoning ?? "") + patch.reasoning : m.reasoning,
                }
              : m,
          ),
        };
        persist(conv);
      };

      await streamChat(
        historyForModel,
        ac.signal,
        {
          onReasoning: (d) => update({ reasoning: d }),
          onContent: (d) => update({ content: d }),
          onError: (m) => setError(m),
          onDone: () => {},
        },
        { target, sessionId: conv.id },
      );

      setBusy(false);
    },
    [persist, target],
  );

  const send = useCallback(
    async (text: string) => {
      if (busy) return;
      let base = active ?? newConversation(card?.id ?? "olmo3-32b");
      if (!active) setActiveId(base.id);

      const userMsg: Msg = { id: uuid(), role: "user", content: text, created_at: Date.now() };
      const title = base.messages.length === 0 ? text.slice(0, 48) : base.title;
      base = {
        ...base,
        title,
        target,
        updated_at: Date.now(),
        messages: [...base.messages, userMsg],
      };
      const history = base.messages.map((m) => ({ role: m.role, content: m.content }));
      await runAssistant(base, history);
    },
    [active, busy, card, runAssistant, target],
  );

  // Regenerate: drop the given assistant turn (and anything after it) and
  // re-run from the preceding conversation. Doubles as retry for a turn that
  // errored or produced no visible answer.
  const regenerate = useCallback(
    async (assistantId: string) => {
      if (busy || !active) return;
      const idx = active.messages.findIndex((m) => m.id === assistantId);
      if (idx < 0) return;
      const base: Conversation = {
        ...active,
        updated_at: Date.now(),
        messages: active.messages.slice(0, idx),
      };
      persist(base);
      const history = base.messages.map((m) => ({ role: m.role, content: m.content }));
      await runAssistant(base, history);
    },
    [active, busy, persist, runAssistant],
  );

  return (
    <div className={`app ${navOpen ? "nav-open" : ""}`}>
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        onNew={() => {
          startNew();
          setNavOpen(false);
        }}
        onSelect={(id) => {
          setActiveId(id);
          setNavOpen(false);
        }}
        onDelete={removeConv}
        onClose={() => setNavOpen(false)}
      />
      <div className="nav-backdrop" onClick={() => setNavOpen(false)} aria-hidden="true" />
      <div className="main">
        <div className="topbar">
          <button
            className="hamburger"
            onClick={() => setNavOpen((v) => !v)}
            aria-label="Toggle menu"
            aria-expanded={navOpen}
          >
            ☰
          </button>
          <ModelCard card={card} />
          <div className="topbar-right">
            <TargetPicker targets={targets} value={target} onChange={setTarget} />
            {targets.some((t) => t.id === "agentverse" && t.live) && (
              <button className="dir-btn" onClick={() => setDirOpen(true)} title="Browse Agentverse agents">
                🔎 Agents
              </button>
            )}
            <span className="badge">verifiable · open · local-first</span>
          </div>
        </div>

        {activeTarget && !activeTarget.sovereign && (
          <div className="sovereignty-banner">
            ⚠ <strong>{activeTarget.label}</strong> — {activeTarget.note} Your ATLAS chats stay
            private on The Beast's stack; this mode does not.
          </div>
        )}

        {active && active.messages.length > 0 ? (
          <div className="thread" ref={threadRef}>
            <div className="thread-inner">
              {active.messages.map((m, i) => {
                const isLast = i === active.messages.length - 1;
                return (
                  <Message
                    key={m.id}
                    msg={m}
                    streaming={busy && isLast && m.role === "assistant"}
                    canRegenerate={!busy && isLast && m.role === "assistant"}
                    onRegenerate={() => regenerate(m.id)}
                  />
                );
              })}
              {error && <div className="err">⚠ {error}</div>}
            </div>
          </div>
        ) : (
          <div className="empty">
            <div>
              <img className="wolf" src="/favicon.svg" alt="" />
              <h1>
                Atlas<span className="accent">Chat</span>
              </h1>
              <p>
                A 32B reasoning model on The Beast's own Rust/CUDA stack. Open weights, reasoning you
                can see, answers you can verify. Your history stays in your browser.
              </p>
              <div className="suggestions">
                {SUGGESTIONS.map((s) => (
                  <button key={s} onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
              {error && <div className="err">⚠ {error}</div>}
            </div>
          </div>
        )}

        <Composer onSend={send} onStop={stop} busy={busy} seed={seed} onSeedConsumed={() => setSeed("")} />
      </div>

      <AgentDirectory
        open={dirOpen}
        onClose={() => setDirOpen(false)}
        onPick={(a) => {
          // Switch to the Agentverse auto-route and seed a directed prompt into
          // the composer; the ASI:One router prefers the named agent when it
          // fits. The user completes and sends the message themselves.
          setTarget("agentverse");
          setDirOpen(false);
          setSeed(`Using the Agentverse agent "${a.name}" (${a.address}), `);
        }}
      />
    </div>
  );
}
