import { test, expect } from "@playwright/test";
import { collectConsole } from "./helpers";

test.describe("Page load & brand", () => {
  test("loads with HTTP 200 and correct title", async ({ page }) => {
    const resp = await page.goto("/");
    expect(resp?.status(), "homepage HTTP status").toBe(200);
    await expect(page).toHaveTitle(/AtlasChat/);
  });

  test("renders AtlasChat brand + tagline, no console errors", async ({ page }) => {
    const errors = collectConsole(page);
    await page.goto("/");

    // Brand wordmark in the sidebar (and hero when empty).
    await expect(page.locator(".sidebar .brand .name")).toContainText("Atlas");
    await expect(page.locator(".sidebar .brand .name")).toContainText("Chat");

    // Hero tagline (empty-state landing).
    const hero = page.locator(".empty");
    await expect(hero).toBeVisible();
    await expect(hero).toContainText(/32B reasoning model/i);
    await expect(hero).toContainText(/Open weights/i);
    await expect(hero).toContainText(/history stays in your browser/i);

    // Composer present and ready.
    await expect(page.locator(".composer textarea")).toBeVisible();
    await expect(page.locator(".composer textarea")).toHaveAttribute("placeholder", /Message AtlasChat/);

    // Suggestion chips render.
    await expect(page.locator(".suggestions button")).toHaveCount(3);

    await page.waitForTimeout(1500);
    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
  });

  test("model card renders a label", async ({ page }) => {
    await page.goto("/");
    const card = page.locator(".model-card");
    await expect(card).toBeVisible();
    await expect(card).toContainText(/OLMo-3-32B-Think|ATLAS/i);
  });

  test("static assets load (js, css, favicon)", async ({ page }) => {
    const bad: string[] = [];
    page.on("response", (r) => {
      const u = r.url();
      if (/\/assets\/|favicon\.svg/.test(u) && r.status() >= 400) bad.push(`${r.status()} ${u}`);
    });
    await page.goto("/", { waitUntil: "networkidle" });
    expect(bad, `failed asset loads: ${bad.join(", ")}`).toEqual([]);
  });
});
