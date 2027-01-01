import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, sequence, button } from "../../../test/properties/support.ts";

export const setup = check(sequence(fc.boolean()), async (page, steps) => {
  for (const back of steps) {
    await button(page, "Step 2: Sign in").click();
    await expect(button(page, "Sign in")).toBeDisabled();
    await expect(page.getByText(/Install the CLI in step 1/)).toBeVisible();
    await button(page, back ? "Back" : "Step 1: Install sbx").click();
    await expect(button(page, "Install sbx")).toBeEnabled();
    await expect(button(page, "Check install")).toBeEnabled();
  }
});
