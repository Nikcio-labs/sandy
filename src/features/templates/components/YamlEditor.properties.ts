import * as fc from "fast-check";
import { expect } from "playwright/test";
import { check, sequence } from "../../../test/properties/support.ts";

export const yamlAutocomplete = check(
  fc.record({
    width: fc.oneof(fc.constant(600), fc.integer({ min: 600, max: 1280 })),
    height: fc.oneof(fc.constant(480), fc.integer({ min: 480, max: 820 })),
    nearBottom: fc.boolean(),
    arrows: sequence(fc.constantFrom("ArrowDown", "ArrowUp")),
  }),
  async (page, { width, height, nearBottom, arrows }) => {
    await page.setViewportSize({ width, height });
    const editor = page.locator("textarea.yaml-input");
    await editor.click();
    if (nearBottom) {
      await page.keyboard.press("Control+End");
      await page.keyboard.press("Enter");
    } else {
      await page.keyboard.press("Control+Home");
      await page.keyboard.press("Home");
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Home");
    }
    await page.keyboard.press("Control+Space");
    const listbox = page.getByRole("listbox", { name: "YAML autocomplete suggestions" });
    await expect(listbox).toBeVisible();
    const popup = page.locator(".yaml-completions");
    await expect(popup).toBeInViewport({ ratio: 1 });
    await expect(editor).toHaveAttribute("aria-controls", await listbox.getAttribute("id") as string);
    expect(await editor.getAttribute("aria-activedescendant")).toBeTruthy();

    const scrollBefore = await page.locator(".yaml-scroll").evaluate((el) => el.scrollTop);
    for (const key of arrows) {
      await page.keyboard.press(key);
      expect(await editor.getAttribute("aria-activedescendant")).toBeTruthy();
    }
    const scrollAfter = await page.locator(".yaml-scroll").evaluate((el) => el.scrollTop);
    expect(scrollAfter).toBe(scrollBefore);
    await page.keyboard.press("Escape");
    await expect(listbox).toBeHidden();
  },
);
