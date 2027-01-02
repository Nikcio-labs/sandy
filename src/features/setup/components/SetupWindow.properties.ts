import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, sequence, button } from "../../../test/properties/support.ts";

export const setup = check(sequence(fc.boolean()), async (page, steps) => {
  for (const back of steps) {
    await button(page, "Step 2: Sign in").click();
    await expect(button(page, "Sign in")).toBeDisabled();
    await expect(page.getByText(/Install the CLI in step 1/)).toBeVisible();
    const backControl = button(page, back ? "Back" : "Step 1: Install sbx");
    await backControl.dblclick();
    await expect(button(page, "Install sbx")).toBeEnabled();
    await expect(button(page, "Check install")).toBeEnabled();
    await expect(page.getByRole("heading", { name: "Install the sbx CLI" })).toBeVisible();
  }
});

export const pendingSignIn = check(
  fc.constantFrom("back", "step1", "defer"),
  async (page, exit) => {
    await expect(button(page, "Sign in")).toBeDisabled();
    await expect(button(page, "Step 1: Install sbx")).toBeEnabled();
    await expect(button(page, "Back")).toBeEnabled();
    await expect(button(page, "Decide later")).toBeEnabled();
    await expect(button(page, "Set up later")).toBeEnabled();
    if (exit === "defer") {
      await button(page, "Decide later").click();
      await expect(page.getByText(/1 step left for later/)).toBeVisible();
      return;
    }
    await button(page, exit === "back" ? "Back" : "Step 1: Install sbx").click();
    await expect(page.getByRole("heading", { name: "Install the sbx CLI" })).toBeVisible();
    await button(page, "Step 2: Sign in").click();
    await expect(button(page, "Sign in")).toBeEnabled();
  },
);
