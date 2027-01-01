import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, sequence, button } from "../../../test/properties/support.ts";

export const deletion = check(
  fc.tuple(fc.boolean(), sequence(fc.constantFrom("Cancel", "Escape"))),
  async (page, [first, cancellations]) => {
    const name = first ? "Web app" : "Scratch";
    await button(page, new RegExp(`^${name}`)).click();
    const dialog = page.getByRole("dialog", { name: `Delete ${name}?` });
    for (const action of [...cancellations, "Delete template"]) {
      await button(page, "Delete").click();
      await expect(dialog).toBeVisible();
      if (action === "Escape") await page.keyboard.press("Escape");
      else await dialog.getByRole("button", { name: action }).click();
      await expect(dialog).toBeHidden();
    }
    await expect(button(page, first ? /^Scratch/ : /^Web app/)).toBeVisible();
    await expect(button(page, new RegExp(`^${name}`))).toHaveCount(0);
    await button(page, /^Sandboxes/).click();
    await expect(page.locator("[data-sandbox] .rowname")).toHaveText(["web", "experiments"]);
  },
);
