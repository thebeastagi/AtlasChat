import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Lightweight accessibility pass with axe-core. We gate on serious/critical
 * violations only (WCAG 2a/2aa) to keep the check pragmatic for a launch smoke;
 * moderate/minor items are logged for the report.
 */
test.describe("Accessibility (axe quick pass)", () => {
  test("landing page has no serious/critical a11y violations", async ({ page }, testInfo) => {
    // axe is chromium-focused; skip on other engines to avoid noise.
    test.skip(testInfo.project.name !== "chromium", "axe run on chromium only");
    await page.goto("/", { waitUntil: "networkidle" });

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();

    const serious = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    console.log(
      "[a11y] violations:",
      JSON.stringify(results.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length }))),
    );
    expect(
      serious,
      `serious/critical a11y violations: ${serious.map((v) => v.id).join(", ")}`,
    ).toEqual([]);
  });
});
