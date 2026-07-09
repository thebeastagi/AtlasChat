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
  return (
    <div className={`msg ${msg.role}`}>
      <div className="avatar">{isAssistant ? "A" : "You"[0]}</div>
      <div className="body">
        <div className="role">{isAssistant ? "AtlasChat" : "You"}</div>
        {showStatus && <StreamStatus phase={hasReasoning ? "thinking" : "connecting"} />}
        {isAssistant && <ReasoningPanel text={msg.reasoning ?? ""} streaming={streaming} />}
        <Markdown text={msg.content} />
        {isAssistant && !streaming && msg.content.trim() && <VerifyBadge content={msg.content} />}
      </div>
    </div>
  );
}
