import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, sequence, button } from "../../properties/support.ts";

const validName = fc.stringMatching(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,30}$/);
const nameEdit = fc.oneof(
  validName.map((value) => ({ value, valid: true })),
  validName.map((value) => ({ value: `-${value}`, valid: false })),
  fc
    .tuple(validName, fc.constantFrom(" ", "/", "é", "!", "@"))
    .map(([base, separator]) => ({ value: `${base}${separator}x`, valid: false })),
  fc.integer({ min: 127, max: 130 }).map((length) => ({ value: "a".repeat(length), valid: true })),
  fc.constant({ value: "", valid: false }),
);

export const names = check(sequence(nameEdit), async (page, edits) => {
  const field = page.getByPlaceholder("Template name");
  for (const { value, valid } of edits) {
    await field.fill(value);
    await field.blur();
    await expect(field).toHaveValue(value.slice(0, 128));
    if (valid) await expect(field).not.toHaveAttribute("aria-invalid", "true");
    else await expect(field).toHaveAttribute("aria-invalid", "true");
    for (const name of ["Save template", "Save & launch"]) {
      await expect(button(page, name)).toBeEnabled({ enabled: valid });
    }
  }
});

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
