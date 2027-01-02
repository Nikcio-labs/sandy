import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, clickDialogBackdrop, sequence } from "../../../test/properties/support.ts";

export const errors = check(
  fc.record({
    width: fc.integer({ min: 600, max: 1440 }),
    height: fc.integer({ min: 480, max: 900 }),
  }),
  async (page, viewport) => {
    const error = page.getByRole("alert").filter({ hasText: "Stop unavailable" });
    await expect(error).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await expect(page.locator('[data-sandbox="web"]')).toContainText("Running");
    await page.setViewportSize(viewport);
    await expect(error).toBeVisible();
    await expect(error).toBeInViewport({ ratio: 1 });
  },
);

export const lifecycle = check(
  sequence(fc.constantFrom("toggle", "restart")),
  async (page, steps) => {
    const inspector = page.getByRole("complementary", { name: "Sandbox details" });
    let running = true;
    for (const step of steps) {
      const action: string = !running ? "Start sandbox" : step === "toggle" ? "Stop" : "Restart";
      const control = inspector.getByRole("button", { name: action, exact: true });
      await control.focus();
      await control.press("Enter");
      running = action !== "Stop";
      const verb = running ? (action === "Restart" ? "Restarted" : "Started") : "Stopped";
      await expect(page.getByText(`${verb} web.`, { exact: true })).toBeVisible();
      const state = running ? "Running" : "Stopped";
      await expect(page.locator('[data-sandbox="web"]')).toContainText(state);
      await expect(inspector.getByText(state, { exact: true })).toBeVisible();
      for (const name of ["Remove", "Start sandbox", "Restart", "Stop"]) {
        await expect(inspector.getByRole("button", { name, exact: true })).toBeVisible({
          visible: running === (name === "Restart" || name === "Stop"),
        });
      }
      if (!running) {
        const activeText = await page.evaluate(
          () => document.activeElement?.textContent?.trim() ?? "",
        );
        expect(activeText).not.toBe("Remove");
      }
    }
    if (running) {
      await inspector.getByRole("button", { name: "Stop", exact: true }).click();
      await expect(inspector.getByText("Stopped", { exact: true })).toBeVisible();
    }
    await inspector.getByRole("button", { name: "Remove", exact: true }).click();
    const removeDialog = page.getByRole("dialog", { name: "Remove web?" });
    await expect(removeDialog).toBeVisible();
    await clickDialogBackdrop(page);
    await expect(removeDialog).toBeHidden();
    await expect(page.locator('[data-sandbox="web"]')).toBeVisible();
  },
);

export const inspectorScroll = check(
  sequence(fc.constantFrom("experiments", "web")),
  async (page, picks) => {
    await page.setViewportSize({ width: 1120, height: 480 });
    const inspector = page.locator("aside.inspector");
    await expect(inspector).toBeVisible();
    let current = "web";
    for (const next of picks) {
      if (next === current) continue;
      await inspector.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await page.locator(`[data-sandbox="${next}"] .rowselect`).click();
      await expect(inspector.getByRole("heading", { name: next, exact: true })).toBeVisible();
      expect(await inspector.evaluate((el) => el.scrollTop)).toBe(0);
      current = next;
    }
  },
);
