import type { MouseEvent } from "react";
import DOMPurify from "dompurify";
import { Lexer, Marked, type MarkedOptions, type Token, type Tokens, type TokensList } from "marked";
import { openUrl } from "../platform";
import { highlightCode } from "./highlight";

// Rendered markdown comes from untrusted sources (unsigned release notes or sandbox files). Keep the allowlist restricted to README-style markup so generic HTML sanitizing cannot admit forms, form controls, inline styles, or unsafe embedded content inside the trusted webview.
const STRICT_ALLOWED_TAGS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "br",
  "hr",
  "ul",
  "ol",
  "li",
  "strong",
  "em",
  "del",
  "code",
  "pre",
  "blockquote",
  "a",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
];

const DOCUMENT_ALLOWED_TAGS = [
  ...STRICT_ALLOWED_TAGS,
  "div",
  "span",
  "img",
  "sup",
  "sub",
  "details",
  "summary",
  "section",
];

const STRICT_FORBID_TAGS = ["style", "form", "input", "button", "select", "textarea", "img", "svg"];
const DOCUMENT_FORBID_TAGS = [
  "style",
  "form",
  "input",
  "button",
  "select",
  "textarea",
  "svg",
  "script",
  "iframe",
  "object",
  "embed",
];

export const MAX_MARKDOWN_LENGTH = 250_000;

// `marked` recurses once per nested block container (`blockTokens`) and once per nested inline construct (`inlineTokens`). Either path can exhaust the JS call stack or stall the webview on a few kilobytes of repeated markers. Exceeding either limit aborts lexing so callers fall back to plain text instead of crashing.
const MAX_BLOCK_DEPTH = 16;
const MAX_INLINE_DEPTH = 32;

const MARKDOWN_EXTENSION = /\.(?:md|markdown|mdown|mkd|mkdn)$/i;
const SAFE_CLASS = /^(?:md-|hl-|sr-only$)/;
const SAFE_DOCUMENT_ID = /^md-(?:h-[\p{L}\p{N}-]+|task-\d+|fn-[\p{L}\p{N}-]+|fnref-[\p{L}\p{N}-]+)$/u;
const TASK_LINE_PATTERN = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\](?:\s|$))/;
const FOOTNOTE_DEF_PATTERN = /^\[\^([^\s\]]+)\]:\s*(.*)$/;
const HTML_BLOCK_TAG =
  /^<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h1|h2|h3|h4|h5|h6|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?:\s|\/?>|$)/i;

interface SourceLine {
  text: string;
  ending: string;
}

type LineKind =
  | "normal"
  | "fence"
  | "html"
  | "indented-code"
  | "footnote-definition"
  | "footnote-continuation";

interface ClassifiedLine extends SourceLine {
  prefix: string;
  content: string;
  depth: number;
  kind: LineKind;
}

function splitSourceLines(source: string): SourceLine[] {
  const lines: SourceLine[] = [];
  const pattern = /\r\n|\r|\n/g;
  let start = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source))) {
    lines.push({ text: source.slice(start, match.index), ending: match[0] });
    start = match.index + match[0].length;
  }
  if (start < source.length || lines.length === 0) {
    lines.push({ text: source.slice(start), ending: "" });
  }
  return lines;
}

function parseBlockquotePrefix(text: string): { prefix: string; content: string; depth: number } {
  let index = 0;
  let depth = 0;
  while (index < text.length) {
    let probe = index;
    let spaces = 0;
    while (spaces < 3 && text[probe] === " ") {
      probe += 1;
      spaces += 1;
    }
    if (text[probe] !== ">") break;
    index = probe + 1;
    if (text[index] === " ") index += 1;
    depth += 1;
  }
  return { prefix: text.slice(0, index), content: text.slice(index), depth };
}

function stripUpToThreeSpaces(text: string): string {
  let index = 0;
  while (index < 3 && text[index] === " ") index += 1;
  return text.slice(index);
}

function fenceOpen(content: string): { char: string; length: number } | null {
  const body = stripUpToThreeSpaces(content);
  const char = body[0];
  if (char !== "`" && char !== "~") return null;
  let length = 0;
  while (body[length] === char) length += 1;
  if (length < 3) return null;
  const rest = body.slice(length);
  if (char === "`" && rest.includes("`")) return null;
  return { char, length };
}

function fenceCloses(content: string, char: string, length: number): boolean {
  const body = stripUpToThreeSpaces(content);
  if (body[0] !== char) return false;
  let count = 0;
  while (body[count] === char) count += 1;
  return count >= length && body.slice(count).trim() === "";
}

function columnWidth(text: string): number {
  let column = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === "\t") column += 4 - (column % 4);
    else column += 1;
  }
  return column;
}

function indentationWidth(text: string): number {
  let column = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === " ") column += 1;
    else if (char === "\t") column += 4 - (column % 4);
    else break;
  }
  return column;
}

function classifyMarkdownLines(lines: SourceLine[]): {
  classified: ClassifiedLine[];
  definitions: Map<string, string>;
} {
  const classified: ClassifiedLine[] = [];
  const definitions = new Map<string, string>();
  const listStacks = new Map<number, number[]>();
  let fence: { char: string; length: number; depth: number } | null = null;
  let html: { close: string } | { blank: true } | null = null;
  let currentDef: { label: string; contentLines: string[] } | null = null;
  const finishDefinition = () => {
    if (!currentDef) return;
    definitions.set(currentDef.label, currentDef.contentLines.join("\n").trim());
    currentDef = null;
  };

  for (const line of lines) {
    const { prefix, content, depth } = parseBlockquotePrefix(line.text);
    for (const key of listStacks.keys()) {
      if (key > depth) listStacks.delete(key);
    }
    const push = (kind: LineKind) => {
      classified.push({ ...line, prefix, content, depth, kind });
    };

    if (currentDef) {
      if (/^(?: {2,}|\t)/.test(content)) {
        currentDef.contentLines.push(content.replace(/^(?: {1,4}|\t)/, ""));
        push("footnote-continuation");
        continue;
      }
      finishDefinition();
    }

    if (fence) {
      if (depth >= fence.depth) {
        push("fence");
        if (fenceCloses(content, fence.char, fence.length)) fence = null;
        continue;
      }
      fence = null;
    }

    if (html) {
      const closes =
        "blank" in html ? content.trim() === "" : line.text.toLowerCase().includes(html.close);
      push("html");
      if (closes) html = null;
      continue;
    }

    const open = fenceOpen(content);
    if (open) {
      fence = { ...open, depth };
      push("fence");
      continue;
    }

    const stripped = stripUpToThreeSpaces(content);
    const rawTag = /^<(pre|script|style|textarea)(?:\s|>|$)/i.exec(stripped);
    if (rawTag) {
      const close = `</${rawTag[1].toLowerCase()}>`;
      push("html");
      if (!line.text.toLowerCase().includes(close)) html = { close };
      continue;
    }
    if (stripped.startsWith("<!--")) {
      push("html");
      if (!line.text.includes("-->")) html = { close: "-->" };
      continue;
    }
    if (/^<(?:![A-Za-z]|!\[CDATA\[|\?)/.test(stripped)) {
      push("html");
      if (!stripped.includes(">")) html = { close: ">" };
      continue;
    }
    if (HTML_BLOCK_TAG.test(stripped)) {
      push("html");
      html = { blank: true };
      continue;
    }

    if (content.trim() === "") {
      push("normal");
      continue;
    }
    const stacks = listStacks.get(depth) ?? [];
    const indent = indentationWidth(content);
    while (stacks.length && indent < stacks[stacks.length - 1]) stacks.pop();
    listStacks.set(depth, stacks);
    const activeIndent = stacks.length ? stacks[stacks.length - 1] : null;
    if (activeIndent === null ? indent >= 4 : indent >= activeIndent + 4) {
      push("indented-code");
      continue;
    }

    const definition = FOOTNOTE_DEF_PATTERN.exec(content);
    if (definition) {
      currentDef = { label: definition[1], contentLines: [definition[2]] };
      push("footnote-definition");
      continue;
    }

    push("normal");
    const listMatch = /^[ \t]*(?:[-*+]|\d+[.)])(?:[ \t]+|$)/.exec(content);
    if (listMatch) stacks.push(columnWidth(listMatch[0]));
  }
  finishDefinition();
  return { classified, definitions };
}

function inlineCodeRanges(text: string): [number, number][] {
  const runs: { start: number; end: number; length: number; next: number | undefined }[] = [];
  let index = 0;
  while (index < text.length) {
    if (text[index] === "`") {
      let end = index;
      while (text[end] === "`") end += 1;
      runs.push({ start: index, end, length: end - index, next: undefined });
      index = end;
    } else {
      index += 1;
    }
  }
  const lastByLength = new Map<number, number>();
  for (let run = runs.length - 1; run >= 0; run -= 1) {
    runs[run].next = lastByLength.get(runs[run].length);
    lastByLength.set(runs[run].length, run);
  }
  const ranges: [number, number][] = [];
  let cursor = 0;
  while (cursor < runs.length) {
    const next = runs[cursor].next;
    if (next === undefined) {
      cursor += 1;
      continue;
    }
    const end = runs[next].end;
    ranges.push([runs[cursor].start, end]);
    while (cursor < runs.length && runs[cursor].start < end) cursor += 1;
  }
  return ranges;
}

function substituteFootnoteReferences(
  text: string,
  definitions: ReadonlyMap<string, string>,
  used: Map<string, { slug: string; num: number; text: string }>,
  slugCounts: Map<string, number>,
  counter: { next: number },
): string {
  const codeRanges = inlineCodeRanges(text);
  let codeIndex = 0;
  let out = "";
  let last = 0;
  let index = 0;
  while (index < text.length) {
    while (codeIndex < codeRanges.length && codeRanges[codeIndex][1] <= index) {
      codeIndex += 1;
    }
    const range = codeRanges[codeIndex];
    if (range && index >= range[0] && index < range[1]) {
      index = range[1];
      continue;
    }
    if (text.startsWith("[^", index)) {
      let backslashes = 0;
      let probe = index - 1;
      while (probe >= 0 && text[probe] === "\\") {
        backslashes += 1;
        probe -= 1;
      }
      if (backslashes % 2 === 1) {
        index += 1;
        continue;
      }
      let end = index + 2;
      while (end < text.length && !/[\s\]]/.test(text[end]) && text[end] !== "[") end += 1;
      if (end > index + 2 && text[end] === "]") {
        const label = text.slice(index + 2, end);
        const definition = definitions.get(label);
        if (definition !== undefined) {
          let entry = used.get(label);
          if (!entry) {
            const base = slugifyHeading(label);
            const seen = slugCounts.get(base) ?? 0;
            slugCounts.set(base, seen + 1);
            entry = {
              slug: seen === 0 ? base : `${base}-${seen}`,
              num: counter.next++,
              text: definition,
            };
            used.set(label, entry);
          }
          out += text.slice(last, index);
          out += `<sup class="md-fnref"><a id="md-fnref-${entry.slug}" href="#md-fn-${entry.slug}">[${entry.num}]</a></sup>`;
          index = end + 1;
          last = index;
          continue;
        }
        index = end + 1;
        continue;
      }
      if (end === text.length) break;
      index = text[end] === "]" ? end + 1 : end;
      continue;
    }
    index += 1;
  }
  return out + text.slice(last);
}

export function toggleMarkdownTask(source: string, taskIndex: number): string {
  const lines = splitSourceLines(source);
  const { classified } = classifyMarkdownLines(lines);
  let seen = 0;
  for (let index = 0; index < classified.length; index += 1) {
    const line = classified[index];
    if (line.kind !== "normal") continue;
    const match = TASK_LINE_PATTERN.exec(line.text);
    if (!match) continue;
    if (seen === taskIndex) {
      const nextMark = match[2] === " " ? "x" : " ";
      const updated = `${match[1]}${nextMark}${match[3]}${line.text.slice(match[0].length)}`;
      lines[index] = { ...lines[index], text: updated };
      return lines.map((item) => `${item.text}${item.ending}`).join("");
    }
    seen += 1;
  }
  return source;
}

class DepthLimitedLexer extends Lexer {
  private blockDepth = 0;
  private inlineDepth = 0;

  override blockTokens(src: string, tokens?: Token[], lastParagraphClipped?: boolean): Token[];
  override blockTokens(
    src: string,
    tokens?: TokensList,
    lastParagraphClipped?: boolean,
  ): TokensList;
  override blockTokens(
    src: string,
    tokens?: Token[] | TokensList,
    lastParagraphClipped?: boolean,
  ): Token[] | TokensList {
    this.blockDepth += 1;
    if (this.blockDepth > MAX_BLOCK_DEPTH) {
      throw new Error("Markdown exceeds maximum block nesting depth");
    }
    try {
      return super.blockTokens(src, tokens as Token[], lastParagraphClipped);
    } finally {
      this.blockDepth -= 1;
    }
  }

  override inlineTokens(src: string, tokens?: Token[]): Token[] {
    this.inlineDepth += 1;
    if (this.inlineDepth > MAX_INLINE_DEPTH) {
      throw new Error("Markdown exceeds maximum inline nesting depth");
    }
    try {
      return super.inlineTokens(src, tokens);
    } finally {
      this.inlineDepth -= 1;
    }
  }
}

const boundedMarked = new Marked();
boundedMarked.use({
  gfm: true,
  hooks: {
    provideLexer(block = true) {
      return block
        ? (src: string, options?: MarkedOptions) => new DepthLimitedLexer(options).lex(src)
        : (src: string, options?: MarkedOptions) => new DepthLimitedLexer(options).inlineTokens(src);
    },
  },
});

export type RenderedMarkdown =
  | { kind: "html"; html: string; truncated: boolean }
  | { kind: "text"; text: string; truncated: boolean };

export type MarkdownSegment =
  | { kind: "html"; html: string }
  | { kind: "mermaid"; code: string };

export interface ParsedMarkdownDocument {
  truncated: boolean;
  fallbackText?: string;
  segments: MarkdownSegment[];
  imagePaths: string[];
}

export function isMarkdownPath(path: string): boolean {
  return MARKDOWN_EXTENSION.test(path);
}

export function slugifyHeading(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/<[^>]*>/g, "")
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-") || "section"
  );
}

export function resolveSandboxPath(baseFilePath: string, href: string): string {
  const cleaned = href.split(/[?#]/)[0] ?? "";
  let raw = cleaned;
  try {
    raw = decodeURIComponent(cleaned);
  } catch {
    raw = cleaned;
  }
  const slash = baseFilePath.lastIndexOf("/");
  const baseDir = slash >= 0 ? baseFilePath.slice(0, slash) || "/" : "/";
  const combined = raw.startsWith("/") ? raw : `${baseDir === "/" ? "" : baseDir}/${raw}`;
  const resolved: string[] = [];
  for (const part of combined.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") resolved.pop();
    else resolved.push(part);
  }
  return `/${resolved.join("/")}`;
}

function escapeAttr(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function isHttpsUrl(url: string): boolean {
  return /^https:\/\//i.test(url);
}

function isInertScheme(url: string): boolean {
  return (
    url.startsWith("//") ||
    /^(?:mailto|tel|javascript|vbscript|file|data):/i.test(url) ||
    /^[a-z][a-z0-9+.-]*:/i.test(url)
  );
}

function preprocessFootnotesAndDetails(source: string): {
  body: string;
  footnotes: { slug: string; num: number; text: string }[];
} {
  const lines = splitSourceLines(source);
  const { classified, definitions } = classifyMarkdownLines(lines);
  const bodyLines: { text: string; substitute: boolean }[] = [];
  let inDetails = false;

  for (const line of classified) {
    if (line.kind === "footnote-definition" || line.kind === "footnote-continuation") {
      continue;
    }
    if (line.kind !== "normal") {
      bodyLines.push({ text: line.text, substitute: false });
      continue;
    }
    const trimmed = line.text.trim();
    const opensDetails = /^<details(?:\s+[^>]*)?>/i.test(trimmed);
    const closesDetails = /^<\/details>\s*$/i.test(trimmed);
    const startsSummary = /^<summary(?:\s+[^>]*)?>/i.test(trimmed);
    const closesSummary = /^<\/summary>\s*$/i.test(trimmed);
    if (opensDetails) {
      inDetails = true;
      let transformed = line.text;
      if (/<\/summary>/i.test(transformed)) {
        transformed = transformed.replace(/(<\/summary>)/i, "$1\n\n");
      }
      if (/<\/details>/i.test(transformed)) inDetails = false;
      bodyLines.push({ text: transformed, substitute: true });
      continue;
    }
    if (inDetails && startsSummary) {
      const transformed = /<\/summary>/i.test(line.text)
        ? line.text.replace(/(<\/summary>)/i, "$1\n\n")
        : `${line.text}\n`;
      bodyLines.push({ text: transformed, substitute: true });
      continue;
    }
    if (inDetails && closesSummary) {
      bodyLines.push({ text: line.text, substitute: true }, { text: "", substitute: true });
      continue;
    }
    if (inDetails && closesDetails) {
      bodyLines.push(
        { text: "", substitute: true },
        { text: line.text, substitute: true },
        { text: "", substitute: true },
      );
      inDetails = false;
      continue;
    }
    bodyLines.push({ text: line.text, substitute: true });
    if (closesDetails) inDetails = false;
  }

  const used = new Map<string, { slug: string; num: number; text: string }>();
  const slugCounts = new Map<string, number>();
  const counter = { next: 1 };
  if (definitions.size > 0) {
    for (const item of bodyLines) {
      if (!item.substitute || !item.text.includes("[^")) continue;
      item.text = substituteFootnoteReferences(
        item.text,
        definitions,
        used,
        slugCounts,
        counter,
      );
    }
  }

  return {
    body: bodyLines.map((item) => item.text).join("\n"),
    footnotes: [...used.values()],
  };
}

function sanitizeDocumentHtml(
  rawHtml: string,
  interactiveTasks: boolean,
  imageOptions?: {
    basePath?: string;
    resolvedImages?: ReadonlyMap<string, string | null>;
    imagePaths?: Set<string>;
  },
): string {
  const clean = DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS: DOCUMENT_ALLOWED_TAGS,
    ALLOWED_ATTR: [
      "href",
      "src",
      "alt",
      "title",
      "id",
      "class",
      "tabindex",
      "start",
      "open",
      "referrerpolicy",
      "loading",
    ],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    FORBID_TAGS: DOCUMENT_FORBID_TAGS,
    FORBID_ATTR: ["style"],
  });
  const doc = new DOMParser().parseFromString(clean, "text/html");
  for (const el of doc.body.querySelectorAll("*")) {
    const id = el.getAttribute("id");
    if (id !== null && !SAFE_DOCUMENT_ID.test(id)) {
      el.removeAttribute("id");
    }
    const cls = el.getAttribute("class");
    if (cls !== null) {
      const kept = cls.split(/\s+/).filter((token) => SAFE_CLASS.test(token));
      if (kept.length) el.setAttribute("class", kept.join(" "));
      else el.removeAttribute("class");
    }
    if (el.hasAttribute("open") && el.tagName !== "DETAILS") {
      el.removeAttribute("open");
    }
    if (el.tagName === "IMG") {
      const src = el.getAttribute("src")?.trim() ?? "";
      if (src.startsWith("data:image/") || isHttpsUrl(src)) {
        if (isHttpsUrl(src)) {
          el.setAttribute("referrerpolicy", "no-referrer");
          el.setAttribute("loading", "lazy");
        } else {
          el.removeAttribute("referrerpolicy");
          el.removeAttribute("loading");
        }
        continue;
      }
      if (src && imageOptions?.basePath && !isExternalUrl(src) && !isInertScheme(src)) {
        const resolved = resolveSandboxPath(imageOptions.basePath, src);
        imageOptions.imagePaths?.add(resolved);
        const dataUrl = imageOptions.resolvedImages?.get(resolved);
        if (dataUrl && dataUrl.startsWith("data:image/")) {
          el.setAttribute("src", dataUrl);
          el.setAttribute("class", "md-img");
          el.removeAttribute("referrerpolicy");
          el.removeAttribute("loading");
          continue;
        }
        const alt = el.getAttribute("alt") ?? "";
        const span = doc.createElement("span");
        span.className = "md-img-fallback";
        span.textContent =
          dataUrl === null
            ? alt
              ? `Image unavailable: ${alt}`
              : "Image unavailable"
            : alt
              ? `Loading image: ${alt}`
              : "Loading image…";
        el.replaceWith(span);
        continue;
      }
      el.remove();
      continue;
    } else {
      el.removeAttribute("referrerpolicy");
      el.removeAttribute("loading");
    }
    const tabindex = el.getAttribute("tabindex");
    if (tabindex !== null && tabindex !== "0") {
      el.removeAttribute("tabindex");
    }
    if (
      interactiveTasks &&
      el.tagName === "SPAN" &&
      el.classList.contains("md-check") &&
      /^md-task-\d+$/.test(el.id)
    ) {
      el.setAttribute("role", "checkbox");
      el.setAttribute("aria-checked", el.classList.contains("md-checked") ? "true" : "false");
      el.setAttribute("aria-label", "Toggle task");
      el.setAttribute("tabindex", "0");
    }
  }
  return doc.body.innerHTML;
}

function truncateMarkdown(
  source: string,
  maxLength: number,
): { bounded: string; truncated: boolean } {
  if (source.length <= maxLength) return { bounded: source, truncated: false };
  let end = Math.max(0, maxLength);
  const last = source.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return { bounded: source.slice(0, end), truncated: true };
}

export function renderMarkdown(source: string, maxLength = MAX_MARKDOWN_LENGTH): RenderedMarkdown {
  const { bounded, truncated } = truncateMarkdown(source, maxLength);
  try {
    const html = DOMPurify.sanitize(boundedMarked.parse(bounded, { async: false }), {
      ALLOWED_TAGS: STRICT_ALLOWED_TAGS,
      ALLOWED_ATTR: ["href"],
      // ALLOWED_ATTR does not cover these attribute families: DOMPurify admits any data-* or aria-* attribute, with an unfiltered value, unless the corresponding flag is disabled.
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
      FORBID_TAGS: STRICT_FORBID_TAGS,
      FORBID_ATTR: ["style"],
    });
    // Code blocks are scrollable; keep them keyboard-reachable without adding tabindex to the sanitizer's global attribute allowlist.
    const focusableHtml = html.replaceAll("<pre>", '<pre tabindex="0">');
    return { kind: "html", html: focusableHtml, truncated };
  } catch {
    return { kind: "text", text: bounded, truncated };
  }
}

export function parseMarkdownDocument(
  source: string,
  options: {
    basePath?: string;
    resolvedImages?: ReadonlyMap<string, string | null>;
    interactiveTasks?: boolean;
    maxLength?: number;
  } = {},
): ParsedMarkdownDocument {
  const maxLength = options.maxLength ?? MAX_MARKDOWN_LENGTH;
  const { bounded, truncated } = truncateMarkdown(source, maxLength);
  const imagePaths = new Set<string>();
  const headingCounts = new Map<string, number>();
  let taskIndex = 0;

  try {
    const { body, footnotes } = preprocessFootnotesAndDetails(bounded);
    const lexer = new DepthLimitedLexer({ gfm: true });
    const tokens = lexer.lex(body);

    const docMarked = new Marked({ gfm: true });
    docMarked.use({
      renderer: {
        heading(token: Tokens.Heading) {
          const text = this.parser.parseInline(token.tokens);
          const base = slugifyHeading(token.text);
          const seen = headingCounts.get(base) ?? 0;
          headingCounts.set(base, seen + 1);
          const id = `md-h-${seen === 0 ? base : `${base}-${seen}`}`;
          return `<h${token.depth} id="${id}">${text}</h${token.depth}>\n`;
        },
        code(token: Tokens.Code) {
          const lang = (token.lang ?? "").trim().split(/\s+/)[0] ?? "";
          const highlighted = highlightCode(token.text, lang);
          const label = lang ? `<span class="md-code-lang">${escapeAttr(lang)}</span>` : "";
          return `<div class="md-codeblock">${label}<pre tabindex="0"><code>${highlighted}</code></pre></div>\n`;
        },
        listitem(token: Tokens.ListItem) {
          if (token.task) {
            const idx = taskIndex++;
            const inner = this.parser.parse(token.tokens).replace(/^<p>([\s\S]*?)<\/p>\n?/, "$1");
            const cls = token.checked ? "md-check md-checked" : "md-check";
            const state = options.interactiveTasks ? "" : token.checked ? "Checked: " : "Unchecked: ";
            const sr = state ? `<span class="sr-only">${state}</span>` : "";
            return `<li class="md-task"><span id="md-task-${idx}" class="${cls}">${sr}</span><span class="md-task-body">${inner}</span></li>\n`;
          }
          const inner = this.parser.parse(token.tokens);
          return `<li>${inner}</li>\n`;
        },
        table(token: Tokens.Table) {
          const alignClass = (align: "center" | "left" | "right" | null) =>
            align ? ` class="md-align-${align}"` : "";
          let header = "";
          for (let i = 0; i < token.header.length; i += 1) {
            const cell = token.header[i];
            header += `<th${alignClass(token.align[i] ?? null)}>${this.parser.parseInline(cell.tokens)}</th>`;
          }
          let bodyHtml = "";
          for (const row of token.rows) {
            let cells = "";
            for (let i = 0; i < row.length; i += 1) {
              cells += `<td${alignClass(token.align[i] ?? null)}>${this.parser.parseInline(row[i].tokens)}</td>`;
            }
            bodyHtml += `<tr>${cells}</tr>\n`;
          }
          return `<div class="md-table-wrap"><table><thead><tr>${header}</tr></thead><tbody>${bodyHtml}</tbody></table></div>\n`;
        },
        image(token: Tokens.Image) {
          const href = token.href ?? "";
          const alt = escapeAttr(token.text ?? "");
          if (href.startsWith("data:image/")) {
            return `<img class="md-img" src="${escapeAttr(href)}" alt="${alt}">`;
          }
          if (isHttpsUrl(href)) {
            return `<img class="md-img" src="${escapeAttr(href)}" alt="${alt}" referrerpolicy="no-referrer" loading="lazy">`;
          }
          if (!href || isExternalUrl(href) || isInertScheme(href)) {
            const label = token.text ? `Image blocked: ${token.text}` : "Image blocked";
            return `<span class="md-img-fallback">${escapeAttr(label)}</span>`;
          }
          if (!options.basePath) {
            return `<span class="md-img-fallback">${alt || "Image"}</span>`;
          }
          const resolved = resolveSandboxPath(options.basePath, href);
          imagePaths.add(resolved);
          const dataUrl = options.resolvedImages?.get(resolved);
          if (dataUrl) {
            return `<img class="md-img" src="${escapeAttr(dataUrl)}" alt="${alt}">`;
          }
          if (dataUrl === null) {
            return `<span class="md-img-fallback">${escapeAttr(token.text ? `Image unavailable: ${token.text}` : "Image unavailable")}</span>`;
          }
          return `<span class="md-img-fallback">${escapeAttr(token.text ? `Loading image: ${token.text}` : "Loading image…")}</span>`;
        },
      },
    });

    const segments: MarkdownSegment[] = [];
    let batch: Token[] = [];
    const flush = () => {
      if (!batch.length) return;
      const list = Object.assign(batch, { links: tokens.links });
      const rawHtml = docMarked.parser(list as TokensList);
      const html = sanitizeDocumentHtml(rawHtml, Boolean(options.interactiveTasks), {
        basePath: options.basePath,
        resolvedImages: options.resolvedImages,
        imagePaths,
      });
      if (html.trim()) segments.push({ kind: "html", html });
      batch = [];
    };

    for (const token of tokens) {
      if (token.type === "code") {
        const codeToken = token as Tokens.Code;
        if ((codeToken.lang ?? "").trim().toLowerCase() === "mermaid") {
          flush();
          segments.push({ kind: "mermaid", code: codeToken.text });
          continue;
        }
      }
      batch.push(token);
    }
    flush();

    if (footnotes.length > 0) {
      const items = footnotes
        .map((fn) => {
          const inlineTokens = lexer.inlineTokens(fn.text);
          const rendered = docMarked.Parser.parseInline(inlineTokens, docMarked.defaults);
          return `<li id="md-fn-${fn.slug}">${rendered} <a class="md-fn-back" href="#md-fnref-${fn.slug}" title="Back to reference">↩</a></li>`;
        })
        .join("\n");
      const footerHtml = sanitizeDocumentHtml(
        `<section class="md-footnotes"><hr><ol class="md-footnotes-list">${items}</ol></section>`,
        false,
      );
      if (footerHtml.trim()) segments.push({ kind: "html", html: footerHtml });
    }

    return { truncated, segments, imagePaths: [...imagePaths] };
  } catch {
    return {
      truncated,
      fallbackText: bounded,
      segments: [],
      imagePaths: [],
    };
  }
}

// Any anchor that keeps its default action replaces the running app, so every link is intercepted; only absolute http(s) targets leave for the system browser, while relative, protocol-relative, fragment, empty, and mailto links stay inert.
export function handleMarkdownLinkClick(
  event: MouseEvent<HTMLElement>,
  options?: {
    container?: HTMLElement | null;
    basePath?: string;
    onOpenFile?: (resolvedPath: string, anchor?: string) => void;
  },
) {
  const anchor = (event.target as HTMLElement).closest("a");
  if (!anchor) return;
  event.preventDefault();
  const href = anchor.getAttribute("href");
  if (href === null || href === "") return;
  let prefix = 0;
  while (prefix < href.length && href.charCodeAt(prefix) <= 0x20) prefix += 1;
  const trimmed = href.slice(prefix);
  if (trimmed === "") return;

  if (trimmed.startsWith("#")) {
    if (!options?.container) return;
    let fragment = trimmed.slice(1);
    try {
      fragment = decodeURIComponent(fragment);
    } catch {
      // Keep raw fragment if malformed.
    }
    if (!fragment || !fragment.trim()) return;
    const allIds = [...options.container.querySelectorAll<HTMLElement>("[id]")];
    const targetId = `md-h-${slugifyHeading(fragment)}`;
    const target =
      allIds.find((node) => node.id === fragment) ??
      allIds.find((node) => node.id === targetId);
    if (target) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    }
    return;
  }

  if (isExternalUrl(trimmed)) {
    try {
      const url = new URL(trimmed, window.location.href);
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      void openUrl(url.href).catch(() => {});
    } catch {
      // A malformed link cannot be handed to the opener; it stays inert.
    }
    return;
  }

  if (isInertScheme(trimmed)) return;

  if (options?.basePath && options.onOpenFile) {
    const hashIndex = trimmed.indexOf("#");
    const filePart = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;
    const rawAnchor = hashIndex >= 0 ? trimmed.slice(hashIndex + 1) : undefined;
    if (!filePart) return;
    const resolved = resolveSandboxPath(options.basePath, filePart);
    let decodedAnchor = rawAnchor;
    if (rawAnchor) {
      try {
        decodedAnchor = decodeURIComponent(rawAnchor);
      } catch {
        decodedAnchor = rawAnchor;
      }
    }
    options.onOpenFile(resolved, decodedAnchor || undefined);
  }
}
