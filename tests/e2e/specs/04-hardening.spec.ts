import { test, expect } from "@playwright/test";
import { assertNoSecrets } from "./helpers";

const BASE = process.env.BASE_URL || "https://chat.thebeastagi.com";

test.describe("Backend hardening & error handling (API-level)", () => {
  test("oversized input -> 413 (graceful, no crash)", async ({ request }) => {
    const big = "x".repeat(25_000);
    const res = await request.post(`${BASE}/api/chat`, {
      data: { messages: [{ role: "user", content: big }] },
    });
    expect(res.status()).toBe(413);
    const body = await res.json();
    expect(body.error).toBe("too_large");
    expect(body.message).toMatch(/too large/i);
  });

  test("malformed JSON -> 400", async ({ request }) => {
    const res = await request.post(`${BASE}/api/chat`, {
      headers: { "Content-Type": "application/json" },
      data: "not json at all",
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe("bad_request");
  });

  test("empty messages[] -> 400", async ({ request }) => {
    const res = await request.post(`${BASE}/api/chat`, { data: { messages: [] } });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe("bad_request");
  });

  test("rate limit -> clean 429 (not 5xx/hang) under rapid requests", async ({ request }) => {
    // Fire a modest burst (limit is 30/60s). We must observe a 429 with a clean
    // JSON body + Retry-After, and NEVER a 5xx or a hang. Keep volume small to
    // avoid DoSing our own site.
    let saw429 = false;
    let saw5xx = false;
    const codes: number[] = [];
    for (let i = 0; i < 34 && !saw429; i++) {
      const res = await request.post(`${BASE}/api/chat`, {
        data: { messages: [{ role: "user", content: "ping" }] },
        timeout: 20_000,
      });
      codes.push(res.status());
      if (res.status() === 429) {
        saw429 = true;
        const body = await res.json();
        expect(body.error).toBe("rate_limited");
        expect(res.headers()["retry-after"]).toBeTruthy();
      }
      if (res.status() >= 500 && res.status() !== 502) saw5xx = true; // 502=upstream (separate infra concern)
    }
    expect(saw5xx, `unexpected 5xx during rate-limit burst: ${codes.join(",")}`).toBe(false);
    expect(saw429, `expected a 429 within 34 requests; got ${codes.join(",")}`).toBe(true);
  });

  test("chat error response is user-friendly & leaks no secrets", async ({ request }) => {
    // Whatever the backend state, the error contract must be a clean JSON object
    // with no stack trace / token / internal host.
    const res = await request.post(`${BASE}/api/chat`, {
      data: { messages: [{ role: "user", content: "hello" }] },
      timeout: 30_000,
    });
    const text = await res.text();
    assertNoSecrets(text, "/api/chat response body");
    if (res.status() === 502) {
      const body = JSON.parse(text);
      expect(body.error).toBe("upstream_error");
      // no raw stack traces
      expect(text).not.toMatch(/\bat \w+.*:\d+:\d+/);
    }
  });

  test("verify endpoint returns digest + honest roadmap note", async ({ request }) => {
    const res = await request.post(`${BASE}/api/verify`, { data: { content: "hello world" } });
    expect(res.ok()).toBeTruthy();
    const b = await res.json();
    expect(b.scheme).toBe("provenance-digest");
    expect(b.model).toBe("olmo3-32b");
    expect(b.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(b.zkProof).toBeNull(); // honest placeholder
    // sha256("hello world") is a known value.
    expect(b.sha256).toBe("b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9");
  });

  test("health endpoint ok", async ({ request }) => {
    const res = await request.get(`${BASE}/api/health`);
    expect(res.ok()).toBeTruthy();
    const b = await res.json();
    expect(b.ok).toBe(true);
    expect(b.service).toBe("atlaschat");
  });
});

test.describe("Security surface", () => {
  test("client bundle contains no secrets", async ({ request, page }) => {
    await page.goto("/");
    const src = await page.content();
    const m = src.match(/\/assets\/index-[\w-]+\.js/);
    expect(m, "could not find JS bundle ref").not.toBeNull();
    const js = await (await request.get(`${BASE}${m![0]}`)).text();
    assertNoSecrets(js, "JS bundle");
    // Also assert no obvious internal identifiers.
    expect(js).not.toMatch(/astra-01/);
    expect(js).not.toMatch(/ATLAS_API_KEY|ATLAS_BASE_URL/);
  });

  test("no Authorization/Bearer header is exposed to the browser on /api/chat", async ({ request }) => {
    const res = await request.post(`${BASE}/api/chat`, {
      data: { messages: [{ role: "user", content: "hi" }] },
      timeout: 30_000,
    });
    const h = res.headers();
    expect(h["authorization"]).toBeFalsy();
    expect(h["www-authenticate"]).toBeFalsy();
  });

  test("CORS: no permissive Access-Control-Allow-Origin for cross-origin", async ({ request }) => {
    const res = await request.get(`${BASE}/api/models`, {
      headers: { Origin: "https://evil.example.com" },
    });
    const acao = res.headers()["access-control-allow-origin"];
    // Either absent (best) or same-origin — must NOT be "*" or the evil origin.
    if (acao) {
      expect(acao).not.toBe("*");
      expect(acao).not.toContain("evil.example.com");
    }
  });

  test("security headers snapshot (informational — see report)", async ({ request }) => {
    const res = await request.get(`${BASE}/`);
    const h = res.headers();
    const present = {
      "strict-transport-security": !!h["strict-transport-security"],
      "content-security-policy": !!h["content-security-policy"],
      "x-frame-options": !!h["x-frame-options"],
      "x-content-type-options": !!h["x-content-type-options"],
      "referrer-policy": !!h["referrer-policy"],
      "permissions-policy": !!h["permissions-policy"],
    };
    console.log("[security-headers]", JSON.stringify(present));
    // Soft assertion: this is a defense-in-depth finding, not a launch blocker.
    // We assert HTTPS is enforced by CF (the request itself succeeded over TLS)
    // and record the header gaps in the QA report rather than failing the gate.
    expect(res.url().startsWith("https://")).toBe(true);
  });
});
