import type { Conversation } from "../lib/types";

export function Sidebar({
  conversations,
  activeId,
  onNew,
  onSelect,
  onDelete,
}: {
  conversations: Conversation[];
  activeId: string | null;
  onNew: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <img src="/favicon.svg" alt="The Beast" />
        <span className="name">
          Atlas<span className="accent">Chat</span>
        </span>
      </div>
      <button className="new-chat" onClick={onNew}>
        ＋ New chat
      </button>
      <div className="conv-list">
        {conversations.map((c) => (
          <button
            key={c.id}
            className={`conv-item ${c.id === activeId ? "active" : ""}`}
            onClick={() => onSelect(c.id)}
            onAuxClick={(e) => {
              if (e.button === 1) onDelete(c.id);
            }}
            title={c.title}
          >
            {c.title || "New chat"}
          </button>
        ))}
      </div>
      <div className="sidebar-foot">
        Local-first · history stays in your browser.
        <br />
        Served by ATLAS · The Beast.
      </div>
    </aside>
  );
}
