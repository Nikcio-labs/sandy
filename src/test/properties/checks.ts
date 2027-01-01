import * as fc from "fast-check";
import { expect, type Page } from "playwright/test";
import type { Property } from "../stories/properties.ts";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });

const sequence = <T>(item: fc.Arbitrary<T>) => fc.array(item, { minLength: 1, maxLength: 4 });
const query = (...samples: string[]) =>
  sequence(fc.oneof(fc.constantFrom(...samples), fc.string({ maxLength: 18 })));

// Keep the generated input and its type together while giving the runner one interface.
type Visit = (drive: (page: Page) => Promise<void>) => Promise<void>;
function check<T>(input: fc.Arbitrary<T>, drive: (page: Page, value: T) => Promise<void>) {
  return (visit: Visit) => fc.asyncProperty(input, (value) => visit((page) => drive(page, value)));
}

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

export const checks: Record<Property, (visit: Visit) => fc.IAsyncProperty<unknown[]>> = {
  setup: check(sequence(fc.boolean()), async (page, steps) => {
    for (const back of steps) {
      await button(page, "Step 2: Sign in").click();
      await expect(button(page, "Sign in")).toBeDisabled();
      await expect(page.getByText(/Install the CLI in step 1/)).toBeVisible();
      await button(page, back ? "Back" : "Step 1: Install sbx").click();
      await expect(button(page, "Install sbx")).toBeEnabled();
      await expect(button(page, "Check install")).toBeEnabled();
    }
  }),
  search: check(
    query(" WEB ", "opencode", "projects/", "CLAUDE", "no host workspace", ""),
    async (page, edits) => {
      const search = page.getByRole("searchbox", { name: "Search sandboxes" });
      const rows = [
        ["web", "claude", "/home/user/projects/web"],
        ["experiments", "opencode"],
      ];
      for (const text of [...edits, ""]) {
        await search.fill(text);
        const expected = rows.filter((row) => row.join(" ").includes(text.trim().toLowerCase()));
        await expect(page.locator("[data-sandbox] .rowname")).toHaveText(
          expected.map(([name]) => name),
        );
        await expect(page.getByText("No matching sandboxes")).toBeVisible({
          visible: !expected.length,
        });
      }
    },
  ),
  lifecycle: check(sequence(fc.constantFrom("toggle", "restart")), async (page, steps) => {
    const inspector = page.getByRole("complementary", { name: "Sandbox details" });
    let running = true;
    for (const step of steps) {
      const action: string = !running ? "Start sandbox" : step === "toggle" ? "Stop" : "Restart";
      await inspector.getByRole("button", { name: action, exact: true }).click();
      running = action !== "Stop";
      const verb = running ? (action === "Restart" ? "Restarted" : "Started") : "Stopped";
      await expect(page.getByText(`${verb} web.`, { exact: true })).toBeVisible();
      const state = running ? "Running" : "Stopped";
      await expect(page.locator('[data-sandbox="web"]')).toContainText(state);
      await expect(inspector.getByText(state, { exact: true })).toBeVisible();
      for (const name of ["Remove", "Start sandbox", "Restart", "Stop"]) {
        await expect(inspector.getByRole("button", { name, exact: true })).toBeVisible({
          visible: running === (name === "Restart" || name === "Stop"),
        });
      }
    }
  }),
  names: check(sequence(nameEdit), async (page, edits) => {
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
  }),
  connection: check(
    sequence(fc.constantFrom("Terminal", "VS Code", "Done", "Close connection dialog", "Escape")),
    async (page, steps) => {
      const menu = page.getByRole("group", { name: "Open with" });
      const dialog = page.getByRole("dialog");
      for (const [index, choice] of steps.entries()) {
        if (index) await button(page, "Open options for web").click();
        const method = choice === "Terminal" || choice === "VS Code" ? choice : "OpenCode Desktop";
        await menu.getByRole("button", { name: method }).click();
        if (method === "OpenCode Desktop") {
          await expect(dialog).toContainText("web.sbx");
          if (choice === "Escape") await page.keyboard.press("Escape");
          else await button(page, choice).click();
        } else {
          await expect(
            page.getByText(
              method === "Terminal" ? "Opened a terminal for web." : "Requested VS Code for web.",
            ),
          ).toBeVisible();
          await button(page, "Dismiss notification").click();
          await expect(button(page, "Dismiss notification")).toBeHidden();
        }
        await expect(dialog).toBeHidden();
        await expect(button(page, method)).toBeVisible();
      }
    },
  ),
  deletion: check(
    fc.tuple(fc.boolean(), sequence(fc.constantFrom("Cancel", "Escape"))),
    async (page, [first, cancellations]) => {
      const name = first ? "Web app" : "Scratch";
      await button(page, new RegExp(`^${name}`)).click();
      const dialog = page.getByRole("dialog", { name: `Delete ${name}?` });
      for (const action of [...cancellations, "Delete template"]) {
        await button(page, "Delete").click();
        await expect(dialog).toBeVisible();
        if (action === "Escape") await page.keyboard.press("Escape");
        else await dialog.getByRole("button", { name: action }).click();
        await expect(dialog).toBeHidden();
      }
      await expect(button(page, first ? /^Scratch/ : /^Web app/)).toBeVisible();
      await expect(button(page, new RegExp(`^${name}`))).toHaveCount(0);
      await button(page, /^Sandboxes/).click();
      await expect(page.locator("[data-sandbox] .rowname")).toHaveText(["web", "experiments"]);
    },
  ),
  servers: check(query(" LINEAR ", "not", "file", "Ready", "sign-in", ""), async (page, edits) => {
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
  }),
  secrets: check(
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
      await button(page, "Close add-secret dialog").click();
      await expect(page.getByRole("dialog")).toBeHidden();
      await button(page, "Add secret").click();
      await expect(field).toHaveValue("");
      await expect(field).toHaveAttribute("type", "password");
    },
  ),
  suggestions: check(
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
    },
  ),
  tools: check(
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
  ),
  updates: check(sequence(fc.constantFrom("notes", "dismiss")), async (page, steps) => {
    for (const step of steps) {
      if (step === "notes") {
        await button(page, "See changes").click();
        await expect(page.getByRole("dialog")).toContainText("Faster sandbox refreshes");
        await page.keyboard.press("Escape");
      } else {
        await button(page, "Not now").click();
        await button(page, "Check for updates").click();
      }
      await expect(page.getByText("Sandy 0.2.0", { exact: true })).toBeVisible();
      await expect(page.getByRole("dialog")).toBeHidden();
    }
    await button(page, "Download update").click();
    await expect(button(page, "Restart now")).toBeEnabled();
  }),
};

// Storybook reaches these entry states through the story's play function.
export async function prepareApp(page: Page, property: Property) {
  switch (property) {
    case "setup":
    case "search":
    case "lifecycle":
      break;
    case "tools":
    case "names":
      await button(page, "Create sandbox").click();
      await button(page, "Next").click();
      if (property === "tools") break;
      await page
        .locator("label.option")
        .filter({ has: page.getByRole("radio", { name: /^shell\b/ }) })
        .click();
      await button(page, "Choose tools").click();
      await page.locator("label.tool-option").filter({ hasText: "Node.js / PNPM" }).click();
      await button(page, "Choose MCP servers").click();
      await button(page, "Review template").click();
      await page.getByPlaceholder("Template name").fill("web-tools");
      break;
    case "connection":
      await button(page, "Open options for web").click();
      break;
    case "deletion":
      await button(page, "Templates").click();
      break;
    case "servers":
      await button(page, "MCP servers").click();
      await button(page, "Saved (3)").click();
      break;
    case "suggestions":
    case "secrets":
      await button(page, "Settings").click();
      await button(page, /^Secrets/).click();
      await button(page, "Add secret").click();
      break;
    case "updates":
      await button(page, "Settings").click();
      break;
  }
}
