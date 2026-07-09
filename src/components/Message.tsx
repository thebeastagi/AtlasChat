import type { Message as Msg } from "../lib/types";
import { Markdown } from "./Markdown";
import { ReasoningPanel } from "./ReasoningPanel";
import { StreamStatus } from "./StreamStatus";
import { VerifyBadge } from "./VerifyBadge";

export function Message({ msg, streaming }: { msg: Msg; streaming: boolean }) {
  const isAssistant = msg.role === "assistant";
  const hasReasoning = !!(msg.reasoning ?? "").trim();
  const hasContent = !!msg.content.trim();
  // While streaming and no visible answer has landed yet, show the live activity
  // indicator so the (potentially long) think phase never looks frozen.
  const showStatus = isAssistant && streaming && !hasContent;
  const viaAgentverse = isAssistant && msg.target === "agentverse";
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
        {/* Provenance/verify badge applies to ATLAS answers (our stack). The
            Agentverse path is third-party-routed, so we attribute instead. */}
        {isAssistant && !viaAgentverse && !streaming && msg.content.trim() && (
          <VerifyBadge content={msg.content} />
        )}
      </div>
    </div>
  );
}
