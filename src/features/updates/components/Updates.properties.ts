import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, clickDialogBackdrop, sequence, button } from "../../../test/properties/support.ts";

export const updates = check(
  sequence(fc.constantFrom("notes", "notes-backdrop", "dismiss")),
  async (page, steps) => {
    for (const step of steps) {
      if (step === "notes" || step === "notes-backdrop") {
        await button(page, "See changes").click();
        await expect(page.getByRole("dialog")).toContainText("Faster sandbox refreshes");
        if (step === "notes-backdrop") await clickDialogBackdrop(page);
        else await page.keyboard.press("Escape");
      } else {
        await button(page, "Not now").click();
        await button(page, "Check for updates").click();
      }
      await expect(page.getByText("Sandy 0.2.0", { exact: true })).toBeVisible();
      await expect(page.getByRole("dialog")).toBeHidden();
    }
    await button(page, "Download update").click();
    await expect(button(page, "Restart now")).toBeEnabled();
  },
);
