import { Page, expect } from "@playwright/test";

/** Send a prompt via the composer and submit with Enter. */
export async function sendPrompt(page: Page, text: string) {
  const ta = page.locator(".composer textarea");
  await ta.click();
  await ta.fill(text);
  await ta.press("Enter");
}

/**
 * Wait for the assistant turn to reach a terminal state.
 * Returns one of: "answered" (non-empty visible answer), "error" (error banner
 * shown — e.g. backend/tunnel down 502), or "empty" (assistant bubble finished
 * streaming but visible answer is empty — the #168 answer-reserve regression).
 */
export async function waitForAssistantOutcome(
  page: Page,
  timeoutMs = 75_000,
): Promise<{ state: "answered" | "error" | "empty"; answer: string; reasoning: string; errorText: string }> {
  const deadline = Date.now() + timeoutMs;
  const err = page.locator(".err");
  const assistant = page.locator(".msg.assistant").last();
  const md = assistant.locator(".md");

  // Poll until: error banner appears, OR the Stop button disappears (stream done)
  // and we can read the answer, OR timeout.
  while (Date.now() < deadline) {
    if (await err.count()) {
      return { state: "error", answer: "", reasoning: "", errorText: (await err.first().innerText()).trim() };
    }
    const streaming = await page.locator(".composer .stop").count();
    const answer = (await md.count()) ? (await md.first().innerText()).trim() : "";
    const reasoning = (await assistant.locator("details.reasoning .content").count())
      ? (await assistant.locator("details.reasoning .content").first().innerText()).trim()
      : "";
    if (!streaming) {
      // stream finished (send button back). Give the DOM one tick.
      if (answer.length > 0) return { state: "answered", answer, reasoning, errorText: "" };
      // finished but empty answer -> could still be mid-transition; small grace then classify
      await page.waitForTimeout(500);
      const finalAnswer = (await md.count()) ? (await md.first().innerText()).trim() : "";
      const finalErr = (await err.count()) ? (await err.first().innerText()).trim() : "";
      if (finalErr) return { state: "error", answer: "", reasoning, errorText: finalErr };
      if (finalAnswer.length > 0) return { state: "answered", answer: finalAnswer, reasoning, errorText: "" };
      return { state: "empty", answer: "", reasoning, errorText: "" };
    }
    await page.waitForTimeout(750);
  }
  const finalAnswer = (await md.count()) ? (await md.first().innerText()).trim() : "";
  if (finalAnswer.length > 0)
    return { state: "answered", answer: finalAnswer, reasoning: "", errorText: "" };
  return { state: "empty", answer: "", reasoning: "", errorText: "timeout" };
}

/** Collect console errors + page errors during a test. */
export function collectConsole(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

/** Assert no obvious secret material appears in a string. */
export function assertNoSecrets(haystack: string, label: string) {
  const patterns: [RegExp, string][] = [
    [/Bearer\s+[A-Za-z0-9._-]{12,}/, "Bearer token"],
    [/ATLAS_API_KEY/, "ATLAS_API_KEY name"],
    [/ATLAS_BASE_URL/, "ATLAS_BASE_URL name"],
    [/sk-[A-Za-z0-9]{16,}/, "sk- api key"],
    [/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, "JWT"],
    [/[a-z0-9-]+\.cfargotunnel\.com/, "cfargotunnel host"],
    [/[a-z0-9-]+\.trycloudflare\.com/, "trycloudflare host"],
  ];
  for (const [re, name] of patterns) {
    expect(haystack, `${label} should not leak ${name}`).not.toMatch(re);
  }
}
