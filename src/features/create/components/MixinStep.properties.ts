import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, sequence, button } from "../../../test/properties/support.ts";

export const tools = check(
  sequence(fc.constantFrom("Rust / cargo", "GitHub git identity")),
  async (page, steps) => {
    await page
      .locator("label.option")
      .filter({ has: page.getByRole("radio", { name: /^shell\b/ }) })
      .click();
    await button(page, "Choose tools").click();
    const card = (name: string) => page.locator("label.tool-option").filter({ hasText: name });
    const node = "Node.js / PNPM";
    await card(node).click();
    const selected = new Set([node]);
    for (const name of steps) {
      await card(name).click();
      if (!selected.delete(name)) selected.add(name);
      await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(selected.size);
      for (const tool of selected) await expect(card(tool).getByRole("checkbox")).toBeChecked();
    }
    const version = page.getByRole("combobox", { name: /Node.js \/ PNPM version/ });
    await expect(version).toContainText("v4.0.0");
    await version.click();
    await expect(page.getByRole("option", { name: "v3.1.3" })).toBeVisible();
    await version.press("Escape");
    await expect(page.getByRole("listbox")).toBeHidden();
    await expect(version).toContainText("v4.0.0");
    for (const tool of selected) await expect(card(tool).getByRole("checkbox")).toBeChecked();
  },
);
