import * as fc from "fast-check";
import type { Page } from "playwright/test";

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });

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
