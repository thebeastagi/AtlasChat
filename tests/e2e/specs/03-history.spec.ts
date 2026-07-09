import { test, expect } from "@playwright/test";

/**
 * Local-first history: conversations persist in the browser (IndexedDB) and
 * survive a reload. We seed IndexedDB directly to avoid depending on the live
 * backend (which may be under load), then verify the UI restores it. Opt-in
 * sync must NOT fire without an explicit session header.
 */
test.describe("Local-first history persistence", () => {
  test("a seeded conversation is restored after reload", async ({ page }) => {
    await page.goto("/");

    // Seed a conversation straight into IndexedDB (same schema as lib/store.ts).
    const title = "E2E persisted chat " + Date.now();
    await page.evaluate(async (t) => {
      const conv = {
        id: crypto.randomUUID(),
        title: t,
        model: "olmo3-32b",
        created_at: Date.now(),
        updated_at: Date.now(),
        messages: [
          { id: crypto.randomUUID(), role: "user", content: "hello there", created_at: Date.now() },
          { id: crypto.randomUUID(), role: "assistant", content: "general kenobi", reasoning: "", created_at: Date.now() },
        ],
      };
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("atlaschat", 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("conversations"))
            db.createObjectStore("conversations", { keyPath: "id" });
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("conversations", "readwrite");
          tx.objectStore("conversations").put(conv);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    }, title);

    // Reload — the sidebar should list the persisted conversation.
    await page.reload();
    await expect(page.locator(".conv-list")).toContainText(title, { timeout: 10_000 });

    // Selecting it restores the messages into the thread.
    await page.locator(".conv-item", { hasText: title }).click();
    await expect(page.locator(".msg.user")).toContainText("hello there");
    await expect(page.locator(".msg.assistant .md")).toContainText("general kenobi");
  });

  test("no server sync request fires without an explicit session (local-first)", async ({ page }) => {
    const syncCalls: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/conversations")) syncCalls.push(`${r.method()} ${r.url()}`);
    });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    expect(syncCalls, `unexpected sync traffic: ${syncCalls.join(", ")}`).toEqual([]);
  });
});
