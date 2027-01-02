import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, clickDialogBackdrop, sequence, button } from "../../../test/properties/support.ts";

export const connection = check(
  sequence(
    fc.constantFrom("Terminal", "VS Code", "Done", "Close connection dialog", "Escape", "Backdrop"),
  ),
  async (page, steps) => {
    const menu = page.getByRole("group", { name: "Open with" });
    const dialog = page.getByRole("dialog");
    for (const [index, choice] of steps.entries()) {
      if (index) await button(page, "Open options for web").click();
      const method = choice === "Terminal" || choice === "VS Code" ? choice : "OpenCode Desktop";
      await menu.getByRole("button", { name: method }).click();
      if (method === "OpenCode Desktop") {
        await expect(dialog).toContainText("web.sbx");
        const summary = dialog.locator(".ssh-info summary");
        await summary.click();
        await expect(dialog.locator(".ssh-info")).not.toHaveAttribute("open");
        await summary.click();
        await expect(dialog.locator(".ssh-info")).toHaveAttribute("open");
        if (choice === "Escape") await page.keyboard.press("Escape");
        else if (choice === "Backdrop") await clickDialogBackdrop(page);
        else await button(page, choice).click();
      } else {
        await expect(
          page.getByText(
            method === "Terminal" ? "Opened a terminal for web." : "Requested VS Code for web.",
          ),
        ).toBeVisible();
        await button(page, "Dismiss notification").click();
        await expect(button(page, "Dismiss notification")).toBeHidden();
      }
      await expect(dialog).toBeHidden();
      await expect(button(page, method)).toBeVisible();
    }
  },
);
