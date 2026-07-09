import { test, expect } from "@playwright/test";
import { sendPrompt, waitForAssistantOutcome, assertNoSecrets } from "./helpers";

/**
 * Core chat flow against the LIVE site. These tests exercise the real 32B
 * backend, so they can legitimately surface a P0 if the ATLAS tunnel is down
 * (502 upstream_error) — that is reported as a hard failure with a clear message
 * rather than silently skipped, because "chat works" is the launch gate.
 */
test.describe("Core chat flow (live 32B backend)", () => {
  test("multi-step prompt streams a NON-EMPTY answer (#168 answer-reserve)", async ({ page }) => {
    await page.goto("/");
    await sendPrompt(
      page,
      "A train leaves at 3pm at 60mph. Another leaves the same station at 4pm at 80mph, same direction. At what clock time does the second catch the first? Show your steps.",
    );

    // The user message must appear immediately.
    await expect(page.locator(".msg.user").last()).toContainText(/train/i);

    const outcome = await waitForAssistantOutcome(page, 80_000);

    if (outcome.state === "error") {
      // Distinguish a graceful backend outage from a real UI bug. Either way the
      // core flow is NOT working — fail loudly so the launch gate catches it.
      throw new Error(
        `CORE CHAT FAILED — assistant returned an error banner instead of an answer: "${outcome.errorText}". ` +
          `If this is CF Tunnel error 1033 / upstream_error the A100 backend is offline (P0 infra outage).`,
      );
    }
    expect(
      outcome.state,
      `#168 regression: assistant answer was EMPTY (reasoning len=${outcome.reasoning.length}). ` +
        `max_tokens floor may be too low or reserve broken.`,
    ).toBe("answered");
    expect(outcome.answer.length, "visible answer should be non-empty").toBeGreaterThan(0);
    // No secret material should ever appear in a rendered answer.
    assertNoSecrets(outcome.answer, "assistant answer");
    assertNoSecrets(outcome.reasoning, "assistant reasoning");
  });

  test("reasoning <think> panel renders and is collapsible", async ({ page }) => {
    await page.goto("/");
    await sendPrompt(page, "Think step by step: what is 17 * 23? Show the multiplication.");
    const outcome = await waitForAssistantOutcome(page, 80_000);
    test.skip(outcome.state === "error", `backend unreachable: ${outcome.errorText}`);

    const details = page.locator(".msg.assistant").last().locator("details.reasoning");
    // OLMo-3-Think emits <think>; the panel should exist when reasoning is present.
    if (await details.count()) {
      const summary = details.locator("summary");
      await expect(summary).toBeVisible();
      // Collapsible: toggle and assert the open attribute flips.
      const before = await details.evaluate((el: HTMLDetailsElement) => el.open);
      await summary.click();
      const after = await details.evaluate((el: HTMLDetailsElement) => el.open);
      expect(after, "reasoning panel should toggle open/closed").not.toBe(before);
    } else {
      // If no reasoning was emitted for this prompt, the answer must still exist.
      expect(outcome.answer.length).toBeGreaterThan(0);
    }
  });

  test('"Verify this answer" renders provenance (digest + model id)', async ({ page }) => {
    await page.goto("/");
    await sendPrompt(page, "Say the single word: PONG");
    const outcome = await waitForAssistantOutcome(page, 80_000);
    test.skip(outcome.state === "error", `backend unreachable: ${outcome.errorText}`);
    expect(outcome.state).toBe("answered");

    const verifyBtn = page.locator(".verify-btn");
    await expect(verifyBtn).toBeVisible();
    await verifyBtn.click();
    const out = page.locator(".verify-out");
    await expect(out).toBeVisible({ timeout: 15_000 });
    // Model id + sha256 digest, honest "roadmap" proof label.
    await expect(out).toContainText(/olmo3-32b/i);
    await expect(out).toContainText(/sha256/i);
    await expect(out).toContainText(/roadmap|ZK/i);
  });
});
