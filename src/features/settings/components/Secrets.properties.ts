import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, clickDialogBackdrop, sequence, button } from "../../../test/properties/support.ts";

export const disabled = check(
  sequence(fc.constantFrom("ArrowDown", "Space", "Enter", "Backspace", "x")),
  async (page, keys) => {
    for (const [name, value] of [
      ["Scope", "global"],
      ["Secret name", "github"],
    ]) {
      const field = page.getByRole("combobox", { name });
      await expect(field).toBeDisabled();
      await field.click({ force: true });
      for (const key of keys) {
        await page.keyboard.press(key);
        await expect(field).toHaveValue(value);
        await expect(field).toHaveAttribute("aria-expanded", "false");
      }
    }
    await clickDialogBackdrop(page);
    await expect(page.getByRole("dialog", { name: "Add secret" })).toBeVisible();
  },
);

export const focus = check(
  fc.array(fc.constantFrom("Tab", "Shift+Tab", "outside"), { minLength: 2, maxLength: 20 }),
  async (page, keys) => {
    const dialog = page.getByRole("dialog", { name: "Add secret" });
    await expect(dialog).toBeVisible();
    // Autofocus must not pop the Scope suggestions list open on dialog entrance.
    await expect(page.getByRole("listbox", { name: "Scope" })).toBeHidden();
    for (const key of ["outside", ...keys]) {
      if (key === "outside") {
        await page.evaluate(() => {
          const background = [
            ...document.querySelectorAll<HTMLButtonElement>("button:enabled"),
          ].find(
            (button) => !button.closest("dialog,.testing-mode-trigger") && button.checkVisibility(),
          );
          if (!background) throw new Error("Missing background focus target.");
          background.focus();
        });
      } else await page.keyboard.press(key);
      await expect(dialog).toBeVisible();
      expect(
        await dialog.evaluate(
          (el) =>
            el.contains(document.activeElement) ||
            (!document.hasFocus() && document.activeElement === document.body),
        ),
      ).toBe(true);
    }
  },
);

export const secrets = check(
  fc.tuple(fc.string({ minLength: 1, maxLength: 48 }), fc.integer({ min: 1, max: 5 })),
  async (page, [value, clicks]) => {
    const scope = page.getByRole("combobox", { name: "Scope" });
    await scope.click();
    await expect(scope).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(scope).toHaveAttribute("aria-expanded", "false");
    const field = page.getByLabel("New value");
    await expect(field).toHaveAttribute("type", "password");
    await field.fill(value);
    for (let i = 0; i < clicks; i++) {
      await button(page, i % 2 ? "Hide value" : "Show value").click();
      await expect(field).toHaveAttribute("type", i % 2 ? "password" : "text");
      await expect(field).toHaveValue(value);
    }
    await clickDialogBackdrop(page);
    await expect(page.getByRole("dialog")).toBeHidden();
    await button(page, "Add secret").click();
    await expect(field).toHaveValue("");
    await expect(field).toHaveAttribute("type", "password");
    await button(page, "Close add-secret dialog").click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await button(page, "Add secret").click();
    await expect(field).toHaveValue("");
    await expect(field).toHaveAttribute("type", "password");
  },
);

export const suggestions = check(
  fc.record({
    width: fc.oneof(fc.constant(600), fc.integer({ min: 600, max: 1280 })),
    height: fc.oneof(fc.constant(480), fc.integer({ min: 480, max: 820 })),
    suffix: fc.nat(),
    arrows: sequence(fc.constantFrom("ArrowUp", "ArrowDown")),
    prefix: fc.constantFrom("GLO", "glob", "Global", " oba "),
  }),
  async (page, { width, height, suffix, arrows, prefix }) => {
    await page.setViewportSize({ width, height });
    const scope = page.getByRole("combobox", { name: "Scope" });
    const list = page.getByRole("listbox", { name: "Scope" });
    await scope.fill(`unknown-${suffix}`);
    await expect(list.getByRole("option")).toHaveAttribute("aria-disabled", "true");
    await expect(list).toBeInViewport({ ratio: 1 });
    for (const key of arrows) await scope.press(key);
    await expect(scope).not.toHaveAttribute("aria-activedescendant");
    await expect(scope).toHaveValue(`unknown-${suffix}`);
    await scope.fill(prefix);
    await expect(list.getByRole("option", { name: /Global/ })).toBeVisible();
    await scope.press("Enter");
    await expect(scope).toHaveValue("global");
    await expect(list).toBeHidden();
    await scope.click();
    await expect(list).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(list).toBeHidden();
  },
);
