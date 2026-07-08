import type { Message as Msg } from "../lib/types";
import { Markdown } from "./Markdown";
import { ReasoningPanel } from "./ReasoningPanel";
import { VerifyBadge } from "./VerifyBadge";

export function Message({ msg, streaming }: { msg: Msg; streaming: boolean }) {
  const isAssistant = msg.role === "assistant";
  return (
    <div className={`msg ${msg.role}`}>
      <div className="avatar">{isAssistant ? "A" : "You"[0]}</div>
      <div className="body">
        <div className="role">{isAssistant ? "AtlasChat" : "You"}</div>
        {isAssistant && <ReasoningPanel text={msg.reasoning ?? ""} streaming={streaming} />}
        <Markdown text={msg.content} />
        {isAssistant && !streaming && msg.content.trim() && <VerifyBadge content={msg.content} />}
      </div>
    </div>
  );
}
