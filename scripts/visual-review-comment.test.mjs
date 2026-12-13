import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  buildComment,
  MARKER,
  parseReport,
  selectImages,
} from "./visual-review-comment.ts";

/** @type {import("./visual-review-comment.ts").ReviewReport} */
const report = {
  total: 67,
  stories: [
    { id: "windows--dashboard", status: "changed" },
    { id: "foundations--colors", status: "added" },
    { id: "windows--legacy", status: "removed" },
  ],
};

/**
 * @param {string[]} files
 * @returns {Promise<string>}
 */
async function fixture(files) {
  const dir = await mkdtemp(join(tmpdir(), "visual-review-comment-"));
  for (const file of files) await writeFile(join(dir, file), "");
  return dir;
}

await test("image names are derived from the story status", async () => {
  const dir = await fixture([
    "before-windows--dashboard.png",
    "after-windows--dashboard.png",
    "diff-windows--dashboard.png",
    "after-foundations--colors.png",
    "before-windows--legacy.png",
    "diff-windows--legacy.png",
    "after-windows--legacy.png",
  ]);
  try {
    assert.deepEqual(await selectImages(report, dir), [
      "after-foundations--colors.png",
      "after-windows--dashboard.png",
      "before-windows--dashboard.png",
      "before-windows--legacy.png",
      "diff-windows--dashboard.png",
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("the comment embeds the base, PR and difference screenshots", async () => {
  const dir = await fixture([
    "before-windows--dashboard.png",
    "after-windows--dashboard.png",
    "diff-windows--dashboard.png",
    "after-foundations--colors.png",
    "before-windows--legacy.png",
  ]);
  try {
    const body = await buildComment(report, {
      dir,
      imageBaseUrl: "https://example.test/review/",
      runUrl: "https://example.test/run/1",
      headSha: "abcdef0123456789",
      repository: "example/sandy",
    });
    assert.ok(body.startsWith(MARKER));
    assert.match(body, /\*\*1 changed · 1 added · 1 removed\*\* across 67 stories\./);
    assert.match(
      body,
      /https:\/\/example\.test\/review\/diff-windows--dashboard\.png/,
    );
    assert.match(body, /<summary><strong>Added<\/strong> · <code>foundations--colors<\/code><\/summary>/);
    assert.match(body, /Screenshots from \[`abcdef0`\]\(https:\/\/github\.com\/example\/sandy\/commit\/abcdef0123456789\)/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("a settled review reports no visual changes and embeds nothing", async () => {
  const dir = await fixture([]);
  try {
    const body = await buildComment(
      { total: 67, stories: [] },
      { dir, imageBaseUrl: "https://example.test/review" },
    );
    assert.ok(body.startsWith(MARKER));
    assert.match(body, /No visual changes across 67 stories\./);
    assert.doesNotMatch(body, /<details>/);
    assert.doesNotMatch(body, /!\[/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("a large change set is truncated below GitHub's comment limit", async () => {
  const dir = await fixture([]);
  /** @type {import("./visual-review-comment.ts").ReviewStory[]} */
  const stories = [];
  for (let index = 0; index < 160; index += 1) {
    const id = `windows--story-${index}`;
    stories.push({ id, status: "changed" });
    for (const kind of ["before", "after", "diff"]) {
      await writeFile(join(dir, `${kind}-${id}.png`), "");
    }
  }
  try {
    const body = await buildComment(
      { total: stories.length, stories },
      { dir, imageBaseUrl: "https://example.test/review/aaaaaaaaaaaaaaaa" },
    );
    assert.ok(body.length <= 60_000, `comment was ${body.length} characters`);
    assert.match(body, /more stories are available in the workflow artifact\./);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test("the workflow looks for the same comment marker", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/visual-review-comment.yml", import.meta.url),
    "utf8",
  );
  assert.ok(workflow.includes(MARKER), "the workflow must find the comment it updates");
});

await test("a malformed report cannot point the comment at other files", () => {
  assert.throws(
    () => parseReport({ total: 1, stories: [{ id: "../../secret", status: "changed" }] }),
    /invalid story id/,
  );
  assert.throws(
    () => parseReport({ total: 1, stories: [{ id: "windows--dashboard", status: "moved" }] }),
    /invalid status/,
  );
  assert.throws(
    () => parseReport({ total: 1, stories: [{ id: "windows--dashboard", status: "changed" }, { id: "windows--dashboard", status: "added" }] }),
    /repeats/,
  );
  assert.deepEqual(parseReport({ total: 1, stories: [{ id: "windows--dashboard", status: "changed" }] }).stories, [
    { id: "windows--dashboard", status: "changed" },
  ]);
});
