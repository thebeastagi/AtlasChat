import { test, expect } from "@playwright/test";

/**
 * Mobile-responsive layout. Runs on all projects but is most meaningful on the
 * mobile-chrome (Pixel 5) project. Verifies the hero + composer fit the viewport
 * with no horizontal overflow, and key controls remain reachable.
 */
test.describe("Responsive layout", () => {
  test("no horizontal overflow and composer reachable", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".composer textarea")).toBeVisible();

    const overflow = await page.evaluate(() => {
      const de = document.documentElement;
      return { sw: de.scrollWidth, cw: de.clientWidth };
    });
    // Allow a 2px rounding tolerance.
    expect(overflow.sw, "no horizontal scroll (content within viewport)").toBeLessThanOrEqual(
      overflow.cw + 2,
    );

    // Composer input box should be within the viewport width.
    const box = await page.locator(".composer textarea").boundingBox();
    const vw = page.viewportSize()!.width;
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(vw + 2);
  });

  test("explicit small-viewport check (iPhone SE size)", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/");
    await expect(page.locator(".empty, .thread")).toBeVisible();
    await expect(page.locator(".composer textarea")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, "no horizontal overflow at 375px").toBeLessThanOrEqual(2);
  });
});
