import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, sequence, query } from "../../properties/support.ts";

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

export const search = check(
  query(" WEB ", "opencode", "projects/", "CLAUDE", "no host workspace", ""),
  async (page, edits) => {
    const search = page.getByRole("searchbox", { name: "Search sandboxes" });
    const rows = [
      ["web", "claude", "/home/user/projects/web"],
      ["experiments", "opencode"],
    ];
    for (const text of [...edits, ""]) {
      await search.fill(text);
      const expected = rows.filter((row) => row.join(" ").includes(text.trim().toLowerCase()));
      await expect(page.locator("[data-sandbox] .rowname")).toHaveText(
        expected.map(([name]) => name),
      );
      await expect(page.getByText("No matching sandboxes")).toBeVisible({
        visible: !expected.length,
      });
    }
  },
);

export const lifecycle = check(
  sequence(fc.constantFrom("toggle", "restart")),
  async (page, steps) => {
    const inspector = page.getByRole("complementary", { name: "Sandbox details" });
    let running = true;
    for (const step of steps) {
      const action: string = !running ? "Start sandbox" : step === "toggle" ? "Stop" : "Restart";
      await inspector.getByRole("button", { name: action, exact: true }).click();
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
    }
  },
);
