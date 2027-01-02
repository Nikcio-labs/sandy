import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, clickDialogBackdrop, sequence, button } from "../../../test/properties/support.ts";

export const deletion = check(
  fc.tuple(fc.boolean(), sequence(fc.constantFrom("Cancel", "Escape", "Backdrop"))),
  async (page, [first, cancellations]) => {
    const name = first ? "Web app" : "Scratch";
    await button(page, new RegExp(`^${name}`)).click();
    const dialog = page.getByRole("dialog", { name: `Delete ${name}?` });
    for (const action of [...cancellations, "Delete template"]) {
      const trigger = button(page, "Delete");
      await trigger.click();
      await expect(dialog).toBeVisible();
      if (action === "Escape") await page.keyboard.press("Escape");
      else if (action === "Backdrop") await clickDialogBackdrop(page);
      else await dialog.getByRole("button", { name: action }).click();
      await expect(dialog).toBeHidden();
      if (action !== "Delete template") {
        await expect(trigger).toBeFocused();
      }
    }
    const survivor = button(page, first ? /^Scratch/ : /^Web app/);
    await expect(survivor).toBeVisible();
    await expect(button(page, new RegExp(`^${name}`))).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const active = document.activeElement;
          return (
            active?.matches('[data-template-row], input[aria-label="Search templates"]') ?? false
          );
        }),
      )
      .toBe(true);
    await button(page, /^Sandboxes/).click();
    await expect(page.locator("[data-sandbox] .rowname")).toHaveText(["web", "experiments"]);
  },
);

export const templateNavigation = check(
  sequence(fc.constantFrom("list-launch", "detail-launch", "create")),
  async (page, origins) => {
    for (const origin of origins) {
      if (origin === "list-launch") {
        await button(page, "Launch Web app").click();
        await button(page, "Back to Templates").click();
        await expect
          .poll(() =>
            page.evaluate(() =>
              document.activeElement?.matches('[data-template-row]') ?? false,
            ),
          )
          .toBe(true);
      } else if (origin === "detail-launch") {
        await button(page, /^Web app/).click();
        await button(page, "Launch").click();
        await button(page, "Back to Templates").click();
        await expect
          .poll(() =>
            page.evaluate(() =>
              document.activeElement?.matches(".template-inspector-host .panehead .pane-title") ??
              false,
            ),
          )
          .toBe(true);
        await button(page, "Back to Templates").click();
      } else {
        const createButton = button(page, "Create template");
        await createButton.click();
        await button(page, "Back to Templates").click();
        await expect(createButton).toBeFocused();
      }
    }
  },
);
