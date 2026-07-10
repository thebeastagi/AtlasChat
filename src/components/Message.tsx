import { useState } from "react";
import type { Message as Msg } from "../lib/types";
import { Markdown } from "./Markdown";
import { ReasoningPanel } from "./ReasoningPanel";
import { StreamStatus } from "./StreamStatus";
import { VerifyBadge } from "./VerifyBadge";

export function Message({
  msg,
  streaming,
  canRegenerate,
  onRegenerate,
}: {
  msg: Msg;
  streaming: boolean;
  canRegenerate?: boolean;
  onRegenerate?: () => void;
}) {
  const isAssistant = msg.role === "assistant";
  const hasReasoning = !!(msg.reasoning ?? "").trim();
  const hasContent = !!msg.content.trim();
  // While streaming and no visible answer has landed yet, show the live activity
  // indicator so the (potentially long) think phase never looks frozen.
  const showStatus = isAssistant && streaming && !hasContent;
  const viaAgentverse = isAssistant && msg.target === "agentverse";
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard unavailable (insecure ctx / denied) — no-op */
    }
  };

  // Actions appear on finished assistant turns. Regenerate is offered on the
  // last assistant message so a failed/empty/unsatisfying turn can be retried
  // without retyping the prompt.
  const showActions = isAssistant && !streaming;

  return (
    <div className={`msg ${msg.role}`}>
      <div className="avatar">{isAssistant ? "A" : "You"[0]}</div>
      <div className="body">
        <div className="role">
          {isAssistant ? "AtlasChat" : "You"}
          {viaAgentverse && (
            <span className="attribution" title="Answered by an Agentverse agent, routed through ASI:One (third party)">
              · Agentverse via ASI:One ↗
            </span>
          )}
        </div>
        {showStatus && <StreamStatus phase={hasReasoning ? "thinking" : "connecting"} />}
        {isAssistant && <ReasoningPanel text={msg.reasoning ?? ""} streaming={streaming} />}
        <Markdown text={msg.content} />
        {/* If a turn ended with no visible answer (e.g. an upstream error), say
            so and let the user retry instead of leaving a silent empty bubble. */}
        {isAssistant && !streaming && !hasContent && (
          <div className="empty-answer">No answer was produced. Try regenerating.</div>
        )}
        {/* Provenance/verify badge applies to ATLAS answers (our stack). The
            Agentverse path is third-party-routed, so we attribute instead. */}
        {isAssistant && !viaAgentverse && !streaming && hasContent && (
          <VerifyBadge content={msg.content} />
        )}
        {showActions && (
          <div className="msg-actions">
            {hasContent && (
              <button className="msg-action" onClick={copy} title="Copy answer">
                {copied ? "✓ Copied" : "⧉ Copy"}
              </button>
            )}
            {canRegenerate && onRegenerate && (
              <button className="msg-action" onClick={onRegenerate} title="Regenerate this answer">
                ↻ Regenerate
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
