import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check } from "../../../test/properties/support.ts";

export const providersLayout = check(
  fc.record({
    width: fc.oneof(fc.constant(600), fc.integer({ min: 600, max: 1280 })),
    height: fc.oneof(fc.constant(480), fc.integer({ min: 480, max: 860 })),
  }),
  async (page, { width, height }) => {
    await page.setViewportSize({ width, height });
    const version = page.getByRole("combobox", { name: "Version" }).first();
    await version.scrollIntoViewIfNeeded();
    const versionBox = (await version.boundingBox())!;
    const hitVersion = await page.evaluate(
      ({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('input[aria-label="Version"]')),
      { x: versionBox.x + versionBox.width / 2, y: versionBox.y + versionBox.height / 2 },
    );
    expect(hitVersion).toBe(true);

    const refresh = page.getByRole("button", { name: /Refresh/i }).first();
    await refresh.scrollIntoViewIfNeeded();
    const refreshBox = (await refresh.boundingBox())!;
    const hitRefresh = await page.evaluate(
      ({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest("button")),
      { x: refreshBox.x + refreshBox.width / 2, y: refreshBox.y + refreshBox.height / 2 },
    );
    expect(hitRefresh).toBe(true);

    await version.scrollIntoViewIfNeeded();
    await version.click();
    const list = page.getByRole("listbox", { name: "Version" });
    await expect(list).toBeVisible();
    const scrolledOut = await page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>(".panecontent");
      if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 4) return false;
      const input = document.querySelector<HTMLElement>('input[aria-label="Version"]');
      if (!input) return false;
      const before = input.getBoundingClientRect();
      scroller.scrollTop = scroller.scrollHeight;
      const after = input.getBoundingClientRect();
      const bounds = scroller.getBoundingClientRect();
      return (
        after.top !== before.top &&
        (after.bottom <= bounds.top || after.top >= bounds.bottom)
      );
    });
    if (scrolledOut) {
      await expect(list).toBeHidden();
    } else {
      await page.keyboard.press("Escape");
      await expect(list).toBeHidden();
    }

    const repo = page.getByRole("textbox", { name: /Repository/i }).first();
    await repo.scrollIntoViewIfNeeded();
    await repo.fill("not-a-repo");
    await repo.press("Enter");
    const alert = page.locator(".provider-save .banner.error");
    await expect(alert).toBeVisible();
    await expect(alert).toBeInViewport({ ratio: 0.25 });
  },
);
