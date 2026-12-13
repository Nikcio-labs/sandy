import { access, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const MARKER = "<!-- storybook-visual-review -->";

// GitHub rejects comments over 65536 characters. Leave room for the footer so a
// large change set degrades to a link instead of failing to post.
const MAX_LENGTH = 60_000;

type Status = "added" | "changed" | "removed";
type ImageKind = "before" | "after" | "diff";

export type ReviewStory = { id: string; status: Status };
export type ReviewReport = { total: number; stories: ReviewStory[] };

export type CommentOptions = {
  dir?: string;
  imageBaseUrl?: string;
  runUrl?: string;
  headSha?: string;
  repository?: string;
};

const KIND_LABEL: Record<ImageKind, string> = {
  before: "Base",
  after: "PR",
  diff: "Difference",
};

const STATUS_LABEL: Record<Status, string> = {
  added: "Added",
  changed: "Changed",
  removed: "Removed",
};

const STATUS_ORDER: Record<Status, number> = { changed: 0, added: 1, removed: 2 };

/**
 * The comparing script captures `before-<id>.png`, `after-<id>.png` and, for
 * changed stories, `diff-<id>.png`. Deriving the names here keeps the artifact's
 * report from pointing the comment at arbitrary files.
 */
function imagesFor(story: ReviewStory): Array<{ kind: ImageKind; file: string }> {
  const kinds: ImageKind[] =
    story.status === "changed"
      ? ["before", "after", "diff"]
      : [story.status === "added" ? "after" : "before"];
  return kinds.map((kind) => ({ kind, file: `${kind}-${story.id}.png` }));
}

async function exists(directory: string, file: string) {
  try {
    await access(join(directory, file));
    return true;
  } catch {
    return false;
  }
}

export function parseReport(value: unknown): ReviewReport {
  if (!value || typeof value !== "object") throw new Error("Visual review report must be an object");
  const record = value as Record<string, unknown>;
  if (typeof record.total !== "number" || !Number.isInteger(record.total) || record.total < 0) {
    throw new Error("Visual review report has no valid story total");
  }
  if (!Array.isArray(record.stories)) throw new Error("Visual review report has no story list");
  if (record.stories.length > 2_000) throw new Error("Visual review report has too many stories");
  const seen = new Set<string>();
  const stories = record.stories.map((entry): ReviewStory => {
    if (!entry || typeof entry !== "object") throw new Error("Visual review report has an invalid story");
    const { id, status } = entry as Record<string, unknown>;
    if (typeof id !== "string" || id.length > 200 || !/^[\w-]+$/.test(id)) {
      throw new Error(`Visual review report has an invalid story id: ${String(id)}`);
    }
    if (status !== "added" && status !== "changed" && status !== "removed") {
      throw new Error(`Visual review report has an invalid status for ${id}`);
    }
    if (seen.has(id)) throw new Error(`Visual review report repeats ${id}`);
    seen.add(id);
    return { id, status };
  });
  return { total: record.total, stories };
}

export async function selectImages(report: ReviewReport, dir = "visual-review") {
  const files = new Set<string>();
  for (const story of report.stories) {
    for (const { file } of imagesFor(story)) {
      if (await exists(dir, file)) files.add(file);
    }
  }
  return [...files].sort();
}

function storyBlock(story: ReviewStory, images: Array<{ kind: ImageKind; url: string }>) {
  const heading = `<summary><strong>${STATUS_LABEL[story.status]}</strong> · <code>${story.id}</code></summary>`;
  if (images.length === 1) {
    const [{ kind, url }] = images;
    return `<details>\n${heading}\n\n[![${KIND_LABEL[kind]} ${story.id}](${url})](${url})\n\n</details>\n\n`;
  }
  const header = images.map(({ kind }) => KIND_LABEL[kind]);
  const cells = images.map(({ kind, url }) => `[![${KIND_LABEL[kind]} ${story.id}](${url})](${url})`);
  return [
    "<details>",
    heading,
    "",
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => ":--:").join(" | ")} |`,
    `| ${cells.join(" | ")} |`,
    "",
    "</details>",
    "",
    "",
  ].join("\n");
}

export async function buildComment(report: ReviewReport, options: CommentOptions = {}) {
  const dir = options.dir ?? "visual-review";
  const imageBase = options.imageBaseUrl?.replace(/\/+$/, "");
  const stories = [...report.stories].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.id.localeCompare(b.id),
  );

  const counts = stories.reduce(
    (totals, story) => ({ ...totals, [story.status]: totals[story.status] + 1 }),
    { added: 0, changed: 0, removed: 0 },
  );
  const changeSummary = (["changed", "added", "removed"] as const)
    .filter((status) => counts[status] > 0)
    .map((status) => `${counts[status]} ${status}`)
    .join(" · ");
  const summary = changeSummary
    ? `**${changeSummary}** across ${report.total} ${report.total === 1 ? "story" : "stories"}.`
    : `No visual changes across ${report.total} ${report.total === 1 ? "story" : "stories"}.`;

  const prefix = [MARKER, "## Storybook visual review", "", summary, "", ""].join("\n");

  const footerLines = ["---"];
  const attribution: string[] = [];
  if (options.headSha) {
    const short = options.headSha.slice(0, 7);
    attribution.push(
      options.repository
        ? `Screenshots from [\`${short}\`](https://github.com/${options.repository}/commit/${options.headSha})`
        : `Screenshots from \`${short}\``,
    );
  }
  if (options.runUrl) {
    attribution.push(`[Storybook workflow run](${options.runUrl})`);
  }
  if (attribution.length) footerLines.push(`<sub>${attribution.join(" · ")}</sub>`);
  const footer = `${footerLines.join("\n")}\n`;

  const blocks = [];
  for (const story of stories) {
    const images = [];
    for (const { kind, file } of imagesFor(story)) {
      if (!(await exists(dir, file))) continue;
      images.push({ kind, url: imageBase ? `${imageBase}/${file}` : file });
    }
    if (images.length) blocks.push(storyBlock(story, images));
  }

  let body = prefix;
  let omitted = 0;
  for (const [index, block] of blocks.entries()) {
    if (body.length + block.length + footer.length > MAX_LENGTH) {
      omitted = blocks.length - index;
      break;
    }
    body += block;
  }
  if (omitted > 0) {
    const where = options.runUrl ? `the [workflow run](${options.runUrl})` : "the workflow artifact";
    body += `_${omitted} more ${omitted === 1 ? "story is" : "stories are"} available in ${where}._\n\n`;
  }
  body += footer;
  return body;
}

async function main() {
  const args = process.argv.slice(2);
  const listOnly = args.includes("--files");
  const [reportPath = "visual-review/report.json", dir = "visual-review"] = args.filter(
    (arg) => arg !== "--files",
  );
  const report = parseReport(JSON.parse(await readFile(reportPath, "utf8")) as unknown);
  if (listOnly) {
    for (const file of await selectImages(report, dir)) console.log(file);
    return;
  }
  process.stdout.write(
    await buildComment(report, {
      dir,
      imageBaseUrl: process.env.IMAGE_BASE_URL,
      runUrl: process.env.RUN_URL,
      headSha: process.env.HEAD_SHA,
      repository: process.env.GITHUB_REPOSITORY,
    }),
  );
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(resolve(entry)).href) await main();
