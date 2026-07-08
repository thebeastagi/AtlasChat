import { Hono } from "hono";
import type { Env } from "../env";

export const conversations = new Hono<{ Bindings: Env }>();

// Opt-in server sync. Local-first (browser IndexedDB) is the default; these
// routes only run when a client explicitly enables sync. The session id is an
// opaque client-generated token passed as a header — no accounts, no PII.
function sessionId(c: { req: { header: (k: string) => string | undefined } }): string | null {
  return c.req.header("x-atlas-session") ?? null;
}

// GET /api/conversations — list this session's conversations.
conversations.get("/", async (c) => {
  const sid = sessionId(c);
  if (!sid) return c.json({ error: "no_session" }, 400);
  const { results } = await c.env.DB.prepare(
    "SELECT id, title, model, created_at, updated_at FROM conversations WHERE session_id = ? ORDER BY updated_at DESC LIMIT 200",
  )
    .bind(sid)
    .all();
  return c.json({ conversations: results });
});

// GET /api/conversations/:id — full conversation with messages.
conversations.get("/:id", async (c) => {
  const sid = sessionId(c);
  if (!sid) return c.json({ error: "no_session" }, 400);
  const id = c.req.param("id");
  const conv = await c.env.DB.prepare(
    "SELECT id, title, model, created_at, updated_at FROM conversations WHERE id = ? AND session_id = ?",
  )
    .bind(id, sid)
    .first();
  if (!conv) return c.json({ error: "not_found" }, 404);
  const { results } = await c.env.DB.prepare(
    "SELECT id, role, content, reasoning, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC",
  )
    .bind(id)
    .all();
  return c.json({ conversation: conv, messages: results });
});

interface SyncBody {
  id: string;
  title?: string;
  model: string;
  messages: {
    id: string;
    role: string;
    content: string;
    reasoning?: string | null;
    created_at: number;
  }[];
}

// PUT /api/conversations/:id — upsert a conversation + its messages.
conversations.put("/:id", async (c) => {
  const sid = sessionId(c);
  if (!sid) return c.json({ error: "no_session" }, 400);
  const id = c.req.param("id");
  const body = (await c.req.json()) as SyncBody;
  const now = Date.now();

  await c.env.DB.prepare(
    `INSERT INTO conversations (id, session_id, title, model, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, updated_at = excluded.updated_at`,
  )
    .bind(id, sid, body.title ?? "New chat", body.model, now, now)
    .run();

  const stmts = body.messages.map((m) =>
    c.env.DB.prepare(
      `INSERT INTO messages (id, conversation_id, role, content, reasoning, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET content = excluded.content, reasoning = excluded.reasoning`,
    ).bind(m.id, id, m.role, m.content, m.reasoning ?? null, m.created_at),
  );
  if (stmts.length) await c.env.DB.batch(stmts);

  return c.json({ ok: true });
});

// DELETE /api/conversations/:id
conversations.delete("/:id", async (c) => {
  const sid = sessionId(c);
  if (!sid) return c.json({ error: "no_session" }, 400);
  const id = c.req.param("id");
  await c.env.DB.prepare("DELETE FROM conversations WHERE id = ? AND session_id = ?")
    .bind(id, sid)
    .run();
  return c.json({ ok: true });
});
