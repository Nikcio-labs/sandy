import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, sequence, button } from "../../../test/properties/support.ts";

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
