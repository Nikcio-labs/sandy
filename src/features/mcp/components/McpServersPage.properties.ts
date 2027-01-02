import { expect } from "playwright/test";
import { check, clickDialogBackdrop, query, button } from "../../../test/properties/support.ts";

export const servers = check(
  query(" LINEAR ", "not", "file", "Ready", "sign-in", ""),
  async (page, edits) => {
    const rows = [
      ["notion", "remote http web server ready ready"],
      ["linear", "remote http web server needs-auth sign-in needed"],
      ["filesystem", "local stdio local app ready ready"],
    ];
    for (const text of [...edits, ""]) {
      await page.getByRole("searchbox", { name: "Search servers" }).fill(text);
      for (const [name, status] of rows) {
        const visible = `${name} ${status}`.includes(text.trim().toLowerCase());
        await expect(button(page, new RegExp(`^${name}`))).toBeVisible({ visible });
      }
    }
    await button(page, "Add server").click();
    await button(page, "Custom server").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Name" })).toBeFocused();
    await clickDialogBackdrop(page);
    await expect(dialog).toBeHidden();
    await button(page, "Custom server").click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await button(page, /^Linear/).click();
    await expect(dialog).toBeVisible();
    await clickDialogBackdrop(page);
    await expect(dialog).toBeHidden();
  },
);
