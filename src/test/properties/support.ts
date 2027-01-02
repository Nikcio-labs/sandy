import * as fc from "fast-check";
import type { Page } from "playwright/test";

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });

export async function clickDialogBackdrop(page: Page) {
  const point = await page.evaluate(() => {
    const dialogs = [...document.querySelectorAll<HTMLDialogElement>("dialog:modal")].filter((el) =>
      el.checkVisibility(),
    );
    const dialog = dialogs[dialogs.length - 1];
    if (!dialog) return null;
    const rect = dialog.getBoundingClientRect();
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (rect.left >= 4) return { x: Math.floor(rect.left / 2), y: Math.floor(height / 2) };
    if (rect.top >= 4) return { x: Math.floor(width / 2), y: Math.floor(rect.top / 2) };
    if (width - rect.right >= 4) {
      return { x: Math.floor(rect.right + (width - rect.right) / 2), y: Math.floor(height / 2) };
    }
    if (height - rect.bottom >= 4) {
      return { x: Math.floor(width / 2), y: Math.floor(rect.bottom + (height - rect.bottom) / 2) };
    }
    return null;
  });
  if (!point) throw new Error("No clickable backdrop margin found outside the open modal dialog.");
  await page.mouse.click(point.x, point.y);
}

export const sequence = <T>(item: fc.Arbitrary<T>) =>
  fc.array(item, { minLength: 1, maxLength: 4 });
export const query = (...samples: string[]) =>
  sequence(fc.oneof(fc.constantFrom(...samples), fc.string({ maxLength: 18 })));

// Keep the generated input and its type together while giving the runner one interface.
type Visit = (drive: (page: Page) => Promise<void>) => Promise<void>;
export function check<T>(
  input: fc.Arbitrary<T>,
  drive: (page: Page, value: T) => Promise<void>,
): (visit: Visit) => fc.IAsyncProperty<unknown[]> {
  return (visit: Visit) => fc.asyncProperty(input, (value) => visit((page) => drive(page, value)));
}
