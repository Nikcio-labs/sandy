import { execSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium, expect } from "playwright/test";
import { createServer, preview } from "vite-plus";
import { properties, propertyKeys, storyProperties } from "../src/test/stories/properties.ts";
import { runProperty } from "./run-property.ts";
import { invariants } from "../src/test/properties/invariants.ts";

const [target = "both", filter] = process.argv.slice(2);
const selected = propertyKeys.filter(
  (key) => !filter || key === filter || (filter === "fuzz" && key.startsWith("fuzz")),
);
const seed = Number(process.env.FC_SEED ?? randomInt(2 ** 31));
const numRuns = Number(process.env.FC_RUNS ?? 5);
const path = process.env.FC_PATH;
if (!["app", "storybook", "both"].includes(target) || !selected.length) {
  throw new Error(
    `Usage: pnpm test:properties [app|storybook|both] [fuzz|${propertyKeys.join("|")}]`,
  );
}
if (
  !Number.isSafeInteger(numRuns) ||
  numRuns < 1 ||
  !Number.isInteger(seed) ||
  (seed | 0) !== seed
) {
  throw new Error("Provide a positive FC_RUNS and a signed 32-bit FC_SEED.");
}
if (path && (selected.length !== 1 || !process.env.FC_SEED)) {
  throw new Error("Replay requires FC_SEED and a property name.");
}

async function serve(kind: string) {
  const host = "127.0.0.1";
  if (kind === "app") {
    const app = await createServer({ server: { host, port: 0 } });
    await app.listen();
    return app;
  }
  // Use the built preview so a dev-server re-optimization can't reload a generated interaction.
  execSync("pnpm build-storybook --quiet", { stdio: "inherit" });
  return preview({
    configFile: false,
    build: { outDir: "storybook-static" },
    preview: { host, port: 0 },
  });
}

// The Vitest addon runs CSF stories, but never opens the manager or generated Docs pages.
async function checkCatalogue(base: string) {
  const index = JSON.parse(await readFile("storybook-static/index.json", "utf8")) as {
    entries: Record<string, { id: string; type: string; title: string }>;
  };
  const stories = Object.values(index.entries).filter(({ type }) => type === "story");
  const sections = Object.values(index.entries).filter(
    ({ type, id }) => type === "docs" && id.startsWith("windows-"),
  );
  const windows = stories.filter(({ title }) => title.startsWith("Windows/"));
  for (const { components } of invariants) {
    for (const name of components)
      expect(index.entries[`components-${name}`]?.type, name).toBe("story");
  }
  for (const { story } of Object.values(properties))
    expect(index.entries[story]?.type, story).toBe("story");
  for (const story of windows) {
    expect(
      sections.some(({ title }) => story.title === title || story.title.startsWith(`${title}/`)),
      story.title,
    ).toBe(true);
  }
  const page = await browser.newPage();
  page.setDefaultTimeout(7500);
  try {
    for (const { id } of stories.filter(({ title }) => title.startsWith("Components/"))) {
      const slug = id.slice("components-".length);
      const expectedInvariants = invariants.filter(
        ({ components }) => !components.length || components.includes(slug),
      );
      await page.goto(`${base}?path=/story/${id}`);
      const propsTab = page.getByRole("tab", { name: /^Properties/ });
      if ((await propsTab.getAttribute("aria-selected")) !== "true") await propsTab.click();
      const panel = page.getByRole("region", { name: "Story properties" });
      await expect(panel.getByRole("tab", { name: /^Violations\s*0$/ }), id).toBeVisible();
      await expect(
        panel.getByRole("tab", { name: new RegExp(`^Passes\\s*${expectedInvariants.length}$`) }),
        id,
      ).toBeVisible();
      await expect(panel.getByRole("tab", { name: /^Not run/ }), id).toHaveCount(0);
      for (const { title } of expectedInvariants) {
        await expect(panel, id).toContainText(title);
      }
      // Expanding the first rule reveals its full rule description inside the panel.
      await panel
        .getByRole("button", { name: `Expand details for: ${expectedInvariants[0].title}` })
        .click();
      await expect(panel, id).toContainText(expectedInvariants[0].rule);
      await page.getByRole("tab", { name: /^Controls/ }).click();
      await expect(page.locator('[id^="control-"]').first(), id).toBeAttached();
    }
    const interactiveStories = [...new Set(propertyKeys.map((key) => properties[key].story))];
    for (const id of interactiveStories) {
      const expectedKeys = storyProperties(id);
      await page.goto(`${base}?path=/story/${id}`);
      await page.getByRole("tab", { name: /^Properties/ }).click();
      const panel = page.getByRole("region", { name: "Story properties" });
      await expect(panel.getByRole("tab", { name: /^Violations\s*0$/ }), id).toBeVisible();
      const notRunTab = panel.getByRole("tab", {
        name: new RegExp(`^Not run\\s*${expectedKeys.length}$`),
      });
      await expect(notRunTab, id).toBeVisible();
      await notRunTab.click();
      for (const key of expectedKeys) {
        await expect(panel, id).toContainText(properties[key].title);
      }
    }
    for (const { id, title } of sections) {
      const section = id.split("--")[0];
      const rules = Object.values(properties).filter(
        ({ story }) => index.entries[story].title.split("/")[1] === title.split("/")[1],
      );
      expect(rules.length, `Missing property for ${section}`).toBeGreaterThan(0);
      await page.goto(`${base}iframe.html?id=${section}--docs&viewMode=docs`);
      await expect(page.getByRole("heading", { name: "Live states" })).toBeVisible();
      const links = await page
        .locator('a[href^="?path=/story/"]')
        .evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute("href")));
      for (const { id } of windows.filter(
        (story) => story.title === title || story.title.startsWith(`${title}/`),
      )) {
        expect(links).toContain(`?path=/story/${id}`);
      }
      for (const { rule } of rules) {
        await expect(page.locator("body")).toContainText(rule);
      }
    }
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch();
try {
  for (const kind of ["app", "storybook"] as const) {
    if (target !== "both" && target !== kind) continue;
    const server = await serve(kind);
    try {
      const base = server.resolvedUrls!.local[0];
      if (kind === "storybook" && !filter) await checkCatalogue(base);
      for (const key of selected) {
        await runProperty(browser, base, kind, key, { seed, numRuns, path });
      }
    } finally {
      await server.close();
    }
  }
} finally {
  await browser.close();
}
