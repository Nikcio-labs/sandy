import * as fc from "fast-check";
import type { Page } from "playwright/test";
import { check } from "./support.ts";
import { invariants } from "./invariants.ts";

const pointer = fc.record({
  action: fc.constantFrom("click", "dblclick", "hover"),
  target: fc.nat(),
});
const edit = fc.record({
  action: fc.constant("fill"),
  target: fc.nat(),
  text: fc.oneof(
    fc.string({ maxLength: 80 }),
    fc.constantFrom("", " ", "web", "🚀", "0", "https://example.test", "a".repeat(129)),
  ),
});
const keyboard = fc.record({
  action: fc.constant("key"),
  key: fc.constantFrom(
    "Tab",
    "Shift+Tab",
    "Escape",
    "Enter",
    "Space",
    "ArrowDown",
    "ArrowUp",
    "Backspace",
  ),
});
const resize = fc.oneof(
  { weight: 2, arbitrary: fc.constant({ action: "resize" as const, width: 600, height: 480 }) },
  {
    weight: 3,
    arbitrary: fc.record({
      action: fc.constant("resize" as const),
      width: fc.integer({ min: 600, max: 1440 }),
      height: fc.integer({ min: 480, max: 960 }),
    }),
  },
);
const action = fc.oneof(
  { weight: 6, arbitrary: pointer },
  { weight: 2, arbitrary: edit },
  { weight: 3, arbitrary: keyboard },
  { weight: 2, arbitrary: fc.constant({ action: "backdrop" as const }) },
  fc.record({ action: fc.constant("scroll"), delta: fc.constantFrom(360, -360) }),
  resize,
);

// Resolve a generated ordinal against the current hit targets, not a script recorded from a previous page.
async function interact(page: Page, step: typeof action extends fc.Arbitrary<infer T> ? T : never) {
  if (step.action === "resize") {
    await page.setViewportSize({ width: step.width, height: step.height });
    return `resize ${step.width}×${step.height}`;
  }
  if (step.action === "backdrop") {
    const info = await page.evaluate(() => {
      const dialogs = [...document.querySelectorAll<HTMLDialogElement>("dialog:modal")].filter(
        (el) => el.checkVisibility(),
      );
      const dialog = dialogs[dialogs.length - 1];
      if (!dialog) return null;
      const rect = dialog.getBoundingClientRect();
      const width = window.innerWidth;
      const height = window.innerHeight;
      let point: { x: number; y: number } | null = null;
      if (rect.left >= 4) point = { x: Math.floor(rect.left / 2), y: Math.floor(height / 2) };
      else if (rect.top >= 4) point = { x: Math.floor(width / 2), y: Math.floor(rect.top / 2) };
      else if (width - rect.right >= 4) {
        point = { x: Math.floor(rect.right + (width - rect.right) / 2), y: Math.floor(height / 2) };
      } else if (height - rect.bottom >= 4) {
        point = { x: Math.floor(width / 2), y: Math.floor(rect.bottom + (height - rect.bottom) / 2) };
      }
      if (!point) return null;
      const closeBtn = dialog.querySelector<HTMLButtonElement>("[data-dialog-close]");
      const busy =
        dialog.getAttribute("aria-busy") === "true" ||
        Boolean(dialog.querySelector('[aria-busy="true"]')) ||
        Boolean(closeBtn && (closeBtn.disabled || closeBtn.getAttribute("aria-disabled") === "true"));
      const hasPopup = [...dialog.querySelectorAll<HTMLElement>(".select-list")].some((el) =>
        el.checkVisibility(),
      );
      return {
        point,
        busy,
        hasPopup,
        label: dialog.getAttribute("aria-label") || dialog.querySelector("h2")?.textContent?.trim() || "dialog",
      };
    });
    if (!info) return "backdrop (no dialog)";
    await page.mouse.click(info.point.x, info.point.y);
    const stillOpen = await page.evaluate(
      () => new Promise<boolean>((resolve) =>
        requestAnimationFrame(() =>
          resolve(
            [...document.querySelectorAll<HTMLDialogElement>("dialog:modal")].some((el) =>
              el.checkVisibility(),
            ),
          ),
        ),
      ),
    );
    if (info.busy && !stillOpen) {
      throw new Error(`Busy modal dialog "${info.label}" closed on backdrop click.`);
    }
    if (!info.busy && !info.hasPopup && stillOpen) {
      throw new Error(`Modal dialog "${info.label}" did not close on backdrop click.`);
    }
    return `backdrop ${info.label}`;
  }
  if (step.action === "key") {
    await page.keyboard.press(step.key);
    if (await page.locator(".testing-mode-trigger:focus").count())
      await page.keyboard.press(step.key === "Shift+Tab" ? "Shift+Tab" : "Tab");
    return step.key;
  }
  if (step.action === "scroll") {
    const scrolled = await page.evaluate((delta) => {
      const candidates = [
        ...document.querySelectorAll<HTMLElement>(
          '.panecontent, .main, .inspector, dialog[open], .connect-body, .yaml-scroll',
        ),
      ].filter((el) => el.checkVisibility() && el.scrollHeight > el.clientHeight + 4);
      const target = candidates[candidates.length - 1];
      if (!target) return null;
      const before = target.scrollTop;
      target.scrollTop = Math.max(0, Math.min(target.scrollHeight, before + delta));
      return target.className || target.tagName;
    }, step.delta);
    if (scrolled) return `scroll ${step.delta} ${scrolled.slice(0, 30)}`;
    const viewport = page.viewportSize()!;
    await page.mouse.move(viewport.width / 2, viewport.height / 2);
    await page.mouse.wheel(0, step.delta);
    return `scroll ${step.delta}`;
  }
  const target = await page.evaluate(({ target, action }) => {
    const candidates = [
      ...document.querySelectorAll<HTMLElement>(
        'button, input, textarea, summary, label.option, label.tool-option, [role="option"], [role="switch"], [role="button"], [tabindex="0"]',
      ),
    ].flatMap((element) => {
      if (
        element.closest(
          '.testing-mode-trigger, .testing-dialog, [inert], [hidden], [aria-hidden="true"]',
        )
      )
        return [];
      const box = element.getBoundingClientRect();
      const x = box.left + box.width / 2,
        y = box.top + box.height / 2;
      if (!element.contains(document.elementFromPoint(x, y))) return [];
      const editable =
        element.matches(
          'textarea,input:not([type="checkbox"],[type="radio"],[type="range"],[type="file"])',
        ) && !element.matches(":disabled,[readonly]");
      const label = element.getAttribute("aria-label") || element.innerText || element.tagName;
      return [{ x, y, editable, label: label.slice(0, 55) }];
    });
    const inputs = candidates.filter((item) => item.editable);
    const choices = action === "fill" && inputs.length ? inputs : candidates;
    return choices[target % choices.length];
  }, step);
  if (!target) {
    await page.keyboard.press("Tab");
    return "Tab";
  }
  const { x, y, label } = target;
  if (step.action === "hover") await page.mouse.move(x, y);
  else if (step.action === "dblclick") {
    await page.mouse.dblclick(x, y);
    return `dblclick ${label}`;
  } else {
    await page.mouse.click(x, y);
    if (step.action === "fill" && target.editable) {
      await assertInvariants(page);
      await page.keyboard.press("ControlOrMeta+a");
      if (step.text) await page.keyboard.insertText(step.text);
      else await page.keyboard.press("Backspace");
      return `fill ${label}`;
    }
    return `click ${label}`;
  }
  return `hover ${label}`;
}

export async function assertInvariants(page: Page) {
  await page.evaluate(() => new Promise(requestAnimationFrame));
  if (!(await page.locator(".app:visible,.setupwindow:visible,.loading:visible").count()))
    throw new Error("No Sandy window is visible.");
  for (const { check, rule } of invariants) {
    const outcome = await page.evaluate(check);
    if (outcome.violations.length > 0) {
      const details = outcome.violations
        .map((finding) => (finding.html ? `${finding.message} (${finding.html})` : finding.message))
        .join("\n");
      throw new Error(`${rule}\n${details}`);
    }
  }
}

export const fuzz = check(
  fc.array(action, { minLength: 1, maxLength: 30, size: "medium" }),
  async (page, steps) => {
    const trace: string[] = [];
    for (const step of steps) {
      try {
        trace.push(await interact(page, step));
        await assertInvariants(page);
      } catch (error) {
        throw new Error(`${trace.join(" → ")}\n${String(error)}`);
      }
    }
  },
);
