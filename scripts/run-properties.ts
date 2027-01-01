import { execSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import * as fc from "fast-check";
import { chromium, expect } from "playwright/test";
import { createServer, preview } from "vite-plus";
import { windows } from "../.storybook/viewports.ts";
import { properties, type Property } from "../src/test/stories/properties.ts";
import { checks, prepareApp } from "../src/test/properties/checks.ts";

const [target = "both", filter] = process.argv.slice(2);
const keys = Object.keys(properties) as Property[];
const selected = keys.filter((key) => !filter || key === filter);
const seed = Number(process.env.FC_SEED ?? randomInt(2 ** 31));
const numRuns = Number(process.env.FC_RUNS ?? 5);
const path = process.env.FC_PATH;
if (!["app", "storybook", "both"].includes(target) || !selected.length) {
  throw new Error(`Usage: pnpm test:properties [app|storybook|both] [${keys.join("|")}]`);
}
if (
  !Number.isSafeInteger(numRuns) ||
  numRuns < 1 ||
  !Number.isInteger(seed) ||
  (seed | 0) !== seed
) {
  throw new Error("Provide a positive FC_RUNS and a signed 32-bit FC_SEED.");
}
if (path && (!filter || !process.env.FC_SEED)) {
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

// The Vitest addon runs CSF stories, but never opens the generated Docs pages.
async function checkCatalogue(base: string) {
  const index = JSON.parse(await readFile("storybook-static/index.json", "utf8")) as {
    entries: Record<string, { id: string; type: string }>;
  };
  const stories = Object.values(index.entries).filter(({ type }) => type === "story");
  const sections = new Set(
    stories.filter(({ id }) => id.startsWith("windows-")).map(({ id }) => id.split("--")[0]),
  );
  const page = await browser.newPage();
  try {
    for (const section of sections) {
      const rules = Object.values(properties).filter(({ story }) =>
        story.startsWith(`${section}--`),
      );
      expect(rules.length, `Missing property for ${section}`).toBeGreaterThan(0);
      await page.goto(`${base}iframe.html?id=${section}--docs&viewMode=docs`);
      await expect(page.getByRole("heading", { name: "Live states" })).toBeVisible();
      const links = await page
        .locator('a[href^="?path=/story/"]')
        .evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute("href")));
      for (const { id } of stories.filter(({ id }) => id.startsWith(`${section}--`))) {
        expect(links).toContain(`?path=/story/${id}`);
      }
      for (const { rule, components } of rules) {
        await expect(page.locator("body")).toContainText(rule);
        for (const name of components)
          expect(index.entries[`components--${name}`]?.type, name).toBe("story");
      }
    }
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch();
try {
  for (const kind of target === "both" ? ["app", "storybook"] : [target]) {
    const server = await serve(kind);
    try {
      const base = server.resolvedUrls!.local[0];
      if (kind === "storybook" && !filter) await checkCatalogue(base);
      for (const key of selected) {
        const { rule, story } = properties[key];
        const preset = key === "setup" ? "setup" : key === "updates" ? "update" : "ready";
        const url =
          kind === "app"
            ? `${base}?testing=${preset}`
            : `${base}iframe.html?id=${story}&viewMode=story`;
        console.log(`[${kind}/${key}] seed=${seed} runs=${numRuns} ${rule}`);
        const property = checks[key](async (drive) => {
          // Shrinks must start with a clean bridge, update session and remembered Open method.
          const page = await browser.newPage({
            viewport: key === "setup" ? windows.setup : windows.desktop,
            reducedMotion: "reduce",
          });
          page.setDefaultTimeout(5000);
          const errors: Error[] = [];
          page.on("pageerror", (error) => errors.push(error));
          try {
            await page.goto(url);
            if (kind === "app") {
              await expect(page.getByRole("button", { name: "Testing mode" })).toBeVisible();
              await prepareApp(page, key);
            } else {
              await page.waitForSelector("html[data-story-result]");
              await expect(page.locator("html")).toHaveAttribute("data-story-result", "success");
            }
            await drive(page);
            expect(errors).toEqual([]);
          } finally {
            await page.close();
          }
        });
        const result = await fc.check(property, { seed, numRuns, path, endOnFailure: !!path });
        if (result.failed) {
          console.error(
            `Counterexample: ${fc.stringify(result.counterexample)}\nReplay: FC_SEED=${seed} FC_RUNS=${numRuns} FC_PATH=${result.counterexamplePath} pnpm test:properties ${kind} ${key}`,
          );
          throw result.errorInstance;
        }
      }
    } finally {
      await server.close();
    }
  }
} finally {
  await browser.close();
}
