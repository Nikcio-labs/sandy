import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Browser } from "playwright";
import { preview } from "vite-plus";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { windows } from "../.storybook/viewports.ts";

const [baseline, candidate = "storybook-static"] = process.argv.slice(2);
const output = "visual-review";
await mkdir(output, { recursive: true });

async function capture(browser: Browser, directory: string, side: string) {
  const root = resolve(directory);
  const index = JSON.parse(await readFile(resolve(root, "index.json"), "utf8")) as {
    entries: Record<string, { type: string; id: string; tags: string[] }>;
  };
  const stories = Object.values(index.entries).filter((entry) => entry.type === "story");
  if (!stories.length) throw new Error(`No stories found in ${root}`);
  const server = await preview({
    configFile: false,
    build: { outDir: root },
    preview: { host: "127.0.0.1", port: 0 },
  });
  const screenshots = new Map<string, string>();
  const errors: string[] = [];
  try {
    const url = server.resolvedUrls?.local[0];
    if (!url) throw new Error("Storybook preview did not start");
    for (const { id, tags } of stories) {
      if (!/^[\w-]+$/.test(id)) throw new Error(`Unexpected story id: ${id}`);
      let viewport = windows.desktop;
      if (id.startsWith("components--")) viewport = { width: 800, height: 400 };
      if (tags.includes("compact")) viewport = windows.compact;
      if (tags.includes("splash")) viewport = windows.splash;
      if (tags.includes("setup")) viewport = windows.setup;
      const page = await browser.newPage({
        viewport,
        reducedMotion: "reduce",
        timezoneId: "UTC",
        locale: "en-US",
      });
      page.on("pageerror", (error) => errors.push(`${id}: ${error.message}`));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(`${id}: ${message.text().slice(0, 500)}`);
      });
      try {
        await page.clock.setFixedTime(new Date("2026-10-28T09:12:00Z"));
        await page.goto(`${url}iframe.html?viewMode=story&id=${id}`);
        const result = await page.waitForFunction(
          () => document.documentElement.dataset.storyResult,
          null,
          { timeout: 15000 },
        );
        if ((await result.jsonValue()) !== "success") throw new Error("Story failed");
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all([...document.images].map((image) => image.decode()));
        });
        const file = `${side}-${id}.png`;
        await page.screenshot({
          path: `${output}/${file}`,
          fullPage: true,
          animations: "disabled",
        });
        screenshots.set(id, file);
      } catch (error) {
        errors.push(
          `${id}: ${String(error)}\n${(await page.locator("body").innerText()).slice(0, 500)}`,
        );
      } finally {
        await page.close();
      }
    }
  } finally {
    await server.close();
  }
  if (errors.length) throw new Error(errors.join("\n"));
  return screenshots;
}

async function compare(id: string, before: string, after: string) {
  const [a, b] = await Promise.all(
    [before, after].map(async (file) => PNG.sync.read(await readFile(`${output}/${file}`))),
  );
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  function pad(image: PNG) {
    const canvas = new PNG({ width, height, fill: true });
    PNG.bitblt(image, canvas, 0, 0, image.width, image.height, 0, 0);
    return canvas.data;
  }
  const diff = new PNG({ width, height });
  const pixels = pixelmatch(pad(a), pad(b), diff.data, width, height, {
    threshold: 0.01,
    includeAA: true,
  });
  if (pixels === 0) return null;
  const file = `diff-${id}.png`;
  await writeFile(`${output}/${file}`, PNG.sync.write(diff));
  return file;
}

const browser = await chromium.launch();
let before, after;
try {
  before = baseline ? await capture(browser, baseline, "before") : new Map<string, string>();
  after = await capture(browser, candidate, "after");
} finally {
  await browser.close();
}

type Status = "added" | "changed" | "removed";

const sections = [];
const stories: Array<{ id: string; status: Status }> = [];
const counts: Record<Status, number> = { added: 0, changed: 0, removed: 0 };
const summary = [`## Storybook visual review · ${after.size} stories`, ""];
for (const id of new Set([...after.keys(), ...before.keys()])) {
  const a = before.get(id);
  const b = after.get(id);
  const diff = a && b ? await compare(id, a, b) : null;
  if (a && b && !diff) continue;
  const status: Status = !a ? "added" : !b ? "removed" : "changed";
  counts[status] += 1;
  stories.push({ id, status });
  summary.push(`- ${status[0].toUpperCase()}${status.slice(1)}: \`${id}\``);
  const images = [
    [a, "Base"],
    [b, "PR"],
    [diff, "Difference"],
  ]
    .filter(([file]) => file)
    .map(
      ([file, label]) =>
        `<div>${label}<a href="${file}"><img loading="lazy" src="${file}" alt="${label} ${id}"></a></div>`,
    );
  sections.push(`<h2>${status} · ${id}</h2><section>${images.join("")}</section>`);
}
const result = sections.length ? `${sections.length} visual changes` : "No visual changes";
summary.push("", result);
const markdown = summary.join("\n") + "\n";
console.log(markdown);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, markdown);
await writeFile(
  `${output}/report.json`,
  `${JSON.stringify({ total: after.size, counts, stories }, null, 2)}\n`,
);
await writeFile(
  `${output}/index.html`,
  `<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Storybook visual review</title>
<style>
body { margin: 3vw; background: #f7f6f3; color: #24231f; font: 16px system-ui }
h2 { font-size: 18px; margin-top: 40px }
section { display: flex; flex-wrap: wrap; gap: 16px }
div { flex: 1 1 360px; max-width: 1280px }
img { display: block; width: 100%; margin-top: 8px; border: 1px solid #ddd; cursor: zoom-in }
</style><h1>${result}</h1>${sections.join("\n")}</html>`,
);
