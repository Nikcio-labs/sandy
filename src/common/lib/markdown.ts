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
// Raw HTML can reuse these generated class names on the wrong elements, but unknown md-/hl- names are dropped and task controls are authenticated separately by marker attributes and role assignment.
const ALLOWED_CLASS_NAMES = new Set([
  "md-task",
  "md-check",
  "md-checked",
  "md-task-body",
  "md-align-left",
  "md-align-center",
  "md-align-right",
  "md-img",
  "md-img-fallback",
  "md-codeblock",
  "md-code-lang",
  "md-table-wrap",
  "md-fnref",
  "md-footnotes",
  "md-footnotes-list",
  "md-fn-back",
  "sr-only",
  "hl-diff-hunk",
  "hl-diff-meta",
  "hl-diff-add",
  "hl-diff-del",
  "hl-comment",
  "hl-tag",
  "hl-string",
  "hl-attr",
  "hl-keyword",
  "hl-number",
]);
const SAFE_DOCUMENT_ID = /^md-(?:h-[\p{L}\p{N}-]+|task-\d+|fn-[\p{L}\p{N}-]+|fnref-[\p{L}\p{N}-]+)$/u;
const TASK_LINE_PATTERN = /^([ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[)([ xX])(\])(?=[ \t]+\S)/;
const FOOTNOTE_DEF_PATTERN = /^\[\^([^\s\]]+)\]:\s*(.*)$/;
const LINK_DEFINITION_PATTERN = /^ {0,3}\[[^\]\n]+\]:/;
const TASK_MARKER_ATTR = "data-md-task";
const TASK_MARKER_VALUE = "1";
const TASK_MARKER_PATTERN = /\s+data-md-task(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?/gi;
// Generated IDs carry a per-parse nonce so raw HTML (including entity-encoded attribute values that decode inside the DOM) cannot collide with heading, footnote, reference, or task IDs.
const ID_MARKER_ATTR = "data-md-id";
const RESERVED_TASK_CLASSES = new Set(["md-check", "md-checked"]);
let markupNonceCounter = 0;

function createMarkupNonce(): string {
  markupNonceCounter += 1;
  const random = Math.floor(Math.random() * 0xffffffff).toString(36);
  return `n${markupNonceCounter}-${random}`;
}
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
  let originalIndex = 0;
  let pending = "";
  let depth = 0;
  while (true) {
    const current = pending + text.slice(originalIndex);
    if (!current) break;
    let probe = 0;
    let column = 0;
    while (probe < current.length && (current[probe] === " " || current[probe] === "\t")) {
      column += current[probe] === "\t" ? 4 - (column % 4) : 1;
      probe += 1;
    }
    if (current[probe] !== ">" || column > 3) break;
    const leadingOriginalChars = probe - pending.length;
    originalIndex += leadingOriginalChars + 1;
    pending = "";
    depth += 1;
    if (text[originalIndex] === " ") {
      originalIndex += 1;
      continue;
    }
    if (text[originalIndex] === "\t") {
      const markerColumn = column + 1;
      let probeIndex = originalIndex;
      let probeTabColumn = markerColumn;
      let expanded = "";
      while (probeIndex < text.length && (text[probeIndex] === " " || text[probeIndex] === "\t")) {
        if (text[probeIndex] === "\t") {
          const width = 4 - (probeTabColumn % 4);
          expanded += " ".repeat(width);
          probeTabColumn += width;
        } else {
          expanded += " ";
          probeTabColumn += 1;
        }
        probeIndex += 1;
      }
      originalIndex = probeIndex;
      pending = expanded.slice(1);
      continue;
    }
  }
  return { prefix: text.slice(0, originalIndex), content: pending + text.slice(originalIndex), depth };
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
    const listMatch = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$)/.exec(content);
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

function htmlTagEnd(text: string, index: number): number | null {
  if (text.startsWith("<!--", index)) {
    const close = text.indexOf("-->", index + 4);
    return close === -1 ? text.length : close + 3;
  }
  if (text.startsWith("<![CDATA[", index)) {
    const close = text.indexOf("]]>", index + 9);
    return close === -1 ? text.length : close + 3;
  }
  const next = text[index + 1] ?? "";
  const tagLike =
    /[A-Za-z]/.test(next) ||
    (next === "/" && /[A-Za-z]/.test(text[index + 2] ?? "")) ||
    next === "!" ||
    next === "?";
  if (!tagLike) return null;
  let quote: string | null = null;
  for (let probe = index + 1; probe < text.length; probe += 1) {
    const char = text[probe];
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === ">") return probe + 1;
    if (char === "<") return null;
  }
  return null;
}

function inlineDestinationEnd(
  text: string,
  openParen: number,
  failedOpens: Set<number>,
): number | null {
  if (failedOpens.has(openParen)) return null;
  const openStack: number[] = [openParen];
  const markFailed = () => {
    for (const position of openStack) failedOpens.add(position);
    failedOpens.add(openParen);
    return null;
  };
  let index = openParen + 1;
  while (index < text.length && (text[index] === " " || text[index] === "\t")) index += 1;
  if (text[index] === "<") {
    index += 1;
    let closed = false;
    while (index < text.length) {
      const char = text[index];
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === ">") {
        index += 1;
        closed = true;
        break;
      }
      index += 1;
    }
    if (!closed) return markFailed();
  } else {
    while (index < text.length) {
      const char = text[index];
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === "(") {
        openStack.push(index);
        index += 1;
        continue;
      }
      if (char === ")") {
        if (openStack.length === 1) break;
        openStack.pop();
        index += 1;
        continue;
      }
      if (char === " " || char === "\t") break;
      index += 1;
    }
  }
  if (index >= text.length) return markFailed();
  if (text[index] === ")") return index + 1;
  while (index < text.length && (text[index] === " " || text[index] === "\t")) index += 1;
  if (text[index] === ")") return index + 1;
  const titleOpen = text[index];
  if (titleOpen === '"' || titleOpen === "'") {
    index += 1;
    let closed = false;
    while (index < text.length) {
      const char = text[index];
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === titleOpen) {
        index += 1;
        closed = true;
        break;
      }
      index += 1;
    }
    if (!closed) return markFailed();
  } else if (titleOpen === "(") {
    let depth = 1;
    index += 1;
    let closed = false;
    while (index < text.length) {
      const char = text[index];
      if (char === "\\") {
        index += 2;
        continue;
      }
      if (char === "(") depth += 1;
      else if (char === ")") {
        depth -= 1;
        if (depth === 0) {
          index += 1;
          closed = true;
          break;
        }
      }
      index += 1;
    }
    if (!closed) return markFailed();
  } else {
    return markFailed();
  }
  while (index < text.length && (text[index] === " " || text[index] === "\t")) index += 1;
  if (text[index] === ")") return index + 1;
  return markFailed();
}
function isEscapedAt(text: string, index: number): boolean {
  let backslashes = 0;
  for (let probe = index - 1; probe >= 0 && text[probe] === "\\"; probe -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

interface FootnoteEntry {
  slug: string;
  num: number;
  text: string;
  refIds: string[];
}

function substituteFootnoteReferences(
  text: string,
  definitions: ReadonlyMap<string, string>,
  used: Map<string, FootnoteEntry>,
  usedFootnoteSlugs: UniqueIdAllocator,
  usedRefIds: UniqueIdAllocator,
  counter: { next: number },
  idMarker: string,
): string {
  const codeRanges = inlineCodeRanges(text);
  const failedOpens = new Set<number>();
  const bracketStack: { index: number; image: boolean }[] = [];
  let imageAltLabels = 0;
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
    if (text[index] === "<") {
      const tagEnd = htmlTagEnd(text, index);
      if (tagEnd !== null) {
        index = tagEnd;
        continue;
      }
    }
    if (text[index] === "[") {
      if (isEscapedAt(text, index)) {
        index += 1;
        continue;
      }
      const isImageLabel =
        index > 0 && text[index - 1] === "!" && !isEscapedAt(text, index - 1);
      if (!isImageLabel && imageAltLabels === 0 && text.startsWith("[^", index)) {
        let footnoteEnd = index + 2;
        while (
          footnoteEnd < text.length &&
          !/[\s\]]/.test(text[footnoteEnd]) &&
          text[footnoteEnd] !== "["
        ) {
          footnoteEnd += 1;
        }
        if (footnoteEnd > index + 2 && text[footnoteEnd] === "]") {
          const label = text.slice(index + 2, footnoteEnd);
          const definition = definitions.get(label);
          if (definition !== undefined) {
            let entry = used.get(label);
            if (!entry) {
              entry = {
                slug: usedFootnoteSlugs.allocate(slugifyHeading(label)),
                num: counter.next++,
                text: definition,
                refIds: [],
              };
              used.set(label, entry);
            }
            const refId = usedRefIds.allocate(entry.slug);
            entry.refIds.push(refId);
            out += text.slice(last, index);
            out += `<sup class="md-fnref"><a ${ID_MARKER_ATTR}="${idMarker}" id="${refId}" href="#md-fn-${entry.slug}">[${entry.num}]</a></sup>`;
            index = footnoteEnd + 1;
            last = index;
            continue;
          }
          index = footnoteEnd + 1;
          continue;
        }
        if (footnoteEnd === text.length) break;
        index = text[footnoteEnd] === "]" ? footnoteEnd + 1 : footnoteEnd;
        continue;
      }
      bracketStack.push({ index, image: isImageLabel });
      if (isImageLabel) imageAltLabels += 1;
      index += 1;
      continue;
    }
    if (text[index] === "]") {
      if (isEscapedAt(text, index)) {
        index += 1;
        continue;
      }
      const entry = bracketStack.pop();
      if (entry?.image) imageAltLabels -= 1;
      const hasOpen = entry !== undefined;
      if (hasOpen && text[index + 1] === "(") {
        const destinationEnd = inlineDestinationEnd(text, index + 1, failedOpens);
        if (destinationEnd !== null) {
          index = destinationEnd;
          continue;
        }
      }
      index += 1;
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
    if (line.kind !== "normal" || !TASK_LINE_PATTERN.test(line.content)) continue;
    const prefixLength = line.prefix.length;
    const remainder = line.text.slice(prefixLength);
    const match = TASK_LINE_PATTERN.exec(remainder);
    if (!match) continue;
    if (seen === taskIndex) {
      const nextMark = match[2] === " " ? "x" : " ";
      const updated = `${match[1]}${nextMark}${match[3]}${remainder.slice(match[0].length)}`;
      lines[index] = {
        ...lines[index],
        text: `${line.text.slice(0, prefixLength)}${updated}`,
      };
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
  imageFallbackPaths: string[];
}

export function isMarkdownPath(path: string): boolean {
  return MARKDOWN_EXTENSION.test(path);
}

function stripHtmlTagsLinear(text: string): string {
  let out = "";
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf("<", index);
    if (open === -1) {
      out += text.slice(index);
      break;
    }
    out += text.slice(index, open);
    const close = text.indexOf(">", open + 1);
    if (close === -1) {
      out += text.slice(open);
      break;
    }
    index = close + 1;
  }
  return out;
}

function slugifyHeadingText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function slugifyHeadingBase(text: string): string {
  return slugifyHeadingText(stripHtmlTagsLinear(text));
}

export function slugifyHeading(text: string): string {
  return slugifyHeadingBase(text) || "section";
}

class UniqueIdAllocator {
  private readonly used = new Set<string>();
  private readonly nextSuffix = new Map<string, number>();

  constructor(private readonly prefix = "") {}

  allocate(base: string): string {
    const key = base || "section";
    let suffix = this.nextSuffix.get(key) ?? 0;
    let candidate = suffix === 0 ? key : `${key}-${suffix}`;
    while (this.used.has(`${this.prefix}${candidate}`)) {
      suffix += 1;
      candidate = `${key}-${suffix}`;
    }
    this.used.add(`${this.prefix}${candidate}`);
    this.nextSuffix.set(key, suffix + 1);
    return `${this.prefix}${candidate}`;
  }
}

export function findMarkdownAnchorTarget(
  container: ParentNode,
  fragment: string,
): HTMLElement | null {
  let decoded = fragment;
  try {
    decoded = decodeURIComponent(fragment);
  } catch {
    // Keep raw fragment if malformed.
  }
  if (!decoded.trim()) return null;
  const allIds = [...container.querySelectorAll<HTMLElement>("[id]")];
  const direct = allIds.find((node) => node.id === decoded);
  if (direct) return direct;
  const base = slugifyHeadingBase(decoded);
  if (!base) return null;
  const targetId = `md-h-${base}`;
  return allIds.find((node) => node.id === targetId) ?? null;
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

function stripTaskMarker(text: string): string {
  return text.replace(TASK_MARKER_PATTERN, "");
}

function stripRawHtmlDecorations(text: string, idMarker: string): string {
  const stripped = stripTaskMarker(text);
  if (stripped.includes(`${ID_MARKER_ATTR}="${idMarker}"`)) return stripped;
  return stripped.replace(
    /\s+id\s*=\s*(?:"md-(?:h-|task-|fn-|fnref-)[^"]*"|'md-(?:h-|task-|fn-|fnref-)[^']*'|md-(?:h-|task-|fn-|fnref-)[^\s"'=<>`]+)/gi,
    "",
  );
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

interface DetailsLine {
  originalPrefix: string;
  blankPrefix: string;
  continuationPrefix: string;
  content: string;
}

function splitDetailsLine(line: ClassifiedLine): DetailsLine {
  const quoteRaw = line.prefix;
  const rest = line.text.slice(quoteRaw.length);
  let index = 0;
  while (index < rest.length) {
    const whitespaceStart = index;
    while (index < rest.length && (rest[index] === " " || rest[index] === "\t")) index += 1;
    const marker = /^(?:[-*+]|\d{1,9}[.)])(?=[ \t]|$)/.exec(rest.slice(index));
    if (!marker) {
      index = whitespaceStart;
      break;
    }
    index += marker[0].length;
    while (index < rest.length && (rest[index] === " " || rest[index] === "\t")) index += 1;
  }
  while (index < rest.length && (rest[index] === " " || rest[index] === "\t")) index += 1;
  const restPrefix = rest.slice(0, index);
  const content = rest.slice(index);
  const quoteTrimmed = quoteRaw.replace(/[ \t]+$/, "");
  const quoteContinuation = line.depth > 0 ? `${quoteTrimmed} ` : "";
  const indent = columnWidth(restPrefix);
  return {
    originalPrefix: quoteRaw + restPrefix,
    blankPrefix: line.depth > 0 ? quoteTrimmed : "",
    continuationPrefix: `${quoteContinuation}${" ".repeat(indent)}`,
    content,
  };
}

function preprocessFootnotesAndDetails(
  source: string,
  idMarker: string,
): {
  body: string;
  footnotes: FootnoteEntry[];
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
    const details = splitDetailsLine(line);
    const { originalPrefix, blankPrefix, continuationPrefix, content } = details;
    const pushBlank = () => {
      bodyLines.push({ text: blankPrefix, substitute: true });
    };
    const pushContinuation = (text: string) => {
      bodyLines.push({ text: `${continuationPrefix}${text}`, substitute: true });
    };
    const opensDetails = /^<details(?:\s+[^>]*)?>/i.test(content);
    const closesDetails = /^<\/details>\s*$/i.test(content);
    const startsSummary = /^<summary(?:\s+[^>]*)?>/i.test(content);
    const closesSummary = /^<\/summary>\s*$/i.test(content);
    if (opensDetails) {
      inDetails = true;
      const summaryClose = /<\/summary>/i.exec(content);
      if (summaryClose) {
        const end = summaryClose.index + summaryClose[0].length;
        bodyLines.push({ text: originalPrefix + content.slice(0, end), substitute: true });
        pushBlank();
        const rest = content.slice(end).trimStart();
        if (rest) pushContinuation(rest);
      } else {
        bodyLines.push({ text: originalPrefix + content, substitute: true });
      }
      if (/<\/details>/i.test(content)) inDetails = false;
      continue;
    }
    if (inDetails && startsSummary) {
      const summaryClose = /<\/summary>/i.exec(content);
      if (summaryClose) {
        const end = summaryClose.index + summaryClose[0].length;
        bodyLines.push({ text: originalPrefix + content.slice(0, end), substitute: true });
        pushBlank();
        const rest = content.slice(end).trimStart();
        if (rest) pushContinuation(rest);
      } else {
        bodyLines.push({ text: originalPrefix + content, substitute: true });
        pushBlank();
      }
      if (/<\/details>/i.test(content)) inDetails = false;
      continue;
    }
    if (inDetails && closesSummary) {
      bodyLines.push({ text: originalPrefix + content, substitute: true });
      pushBlank();
      continue;
    }
    if (inDetails && closesDetails) {
      pushBlank();
      bodyLines.push({ text: originalPrefix + content, substitute: true });
      pushBlank();
      inDetails = false;
      continue;
    }
    bodyLines.push({
      text: originalPrefix + content,
      substitute: !LINK_DEFINITION_PATTERN.test(content),
    });
    if (closesDetails) inDetails = false;
  }

  const used = new Map<string, FootnoteEntry>();
  const usedFootnoteSlugs = new UniqueIdAllocator();
  const usedRefIds = new UniqueIdAllocator("md-fnref-");
  const counter = { next: 1 };
  if (definitions.size > 0) {
    for (const item of bodyLines) {
      if (!item.substitute || !item.text.includes("[^")) continue;
      item.text = substituteFootnoteReferences(
        item.text,
        definitions,
        used,
        usedFootnoteSlugs,
        usedRefIds,
        counter,
        idMarker,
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
  imageOptions: {
    basePath?: string;
    resolvedImages?: ReadonlyMap<string, string | null>;
    imagePaths?: Set<string>;
    fallbackPaths?: Set<string>;
  } | undefined,
  idMarker: string,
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
      TASK_MARKER_ATTR,
      ID_MARKER_ATTR,
    ],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    FORBID_TAGS: DOCUMENT_FORBID_TAGS,
    FORBID_ATTR: ["style"],
  });
  const doc = new DOMParser().parseFromString(clean, "text/html");
  for (const el of doc.body.querySelectorAll("*")) {
    const markerValue = el.getAttribute(TASK_MARKER_ATTR);
    const idMarkerValue = el.getAttribute(ID_MARKER_ATTR);
    el.removeAttribute(TASK_MARKER_ATTR);
    el.removeAttribute(ID_MARKER_ATTR);
    const originalId = el.getAttribute("id");
    const isGeneratedTask =
      markerValue === TASK_MARKER_VALUE &&
      el.tagName === "SPAN" &&
      originalId !== null &&
      /^md-task-\d+$/.test(originalId) &&
      el.classList.contains("md-check");
    const isGeneratedId = idMarkerValue === idMarker;
    if (originalId !== null) {
      const keepId =
        SAFE_DOCUMENT_ID.test(originalId) && (isGeneratedTask || isGeneratedId);
      if (!keepId) el.removeAttribute("id");
    }
    const cls = el.getAttribute("class");
    if (cls !== null) {
      const kept = cls.split(/\s+/).filter((token) => {
        if (!ALLOWED_CLASS_NAMES.has(token)) return false;
        if (!isGeneratedTask && RESERVED_TASK_CLASSES.has(token)) return false;
        return true;
      });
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
        const absoluteSrc = src.startsWith("/");
        const resolved = resolveSandboxPath(imageOptions.basePath, src);
        imageOptions.imagePaths?.add(resolved);
        if (absoluteSrc) imageOptions.fallbackPaths?.add(resolved);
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
    if (interactiveTasks && isGeneratedTask) {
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

function renderedInlineText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const collect = (node: Node): string => {
    if (node.nodeType === 3) return node.textContent ?? "";
    if (node.nodeType === 1 && (node as Element).tagName === "IMG") {
      return (node as Element).getAttribute("alt") ?? "";
    }
    let text = "";
    node.childNodes.forEach((child) => {
      text += collect(child);
    });
    return text;
  };
  return collect(doc.body);
}

function isMermaidLanguage(lang: string | undefined): boolean {
  const language = (lang ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  return language === "mermaid";
}

interface MermaidMarker {
  mermaid: true;
  code: string;
}

type MermaidPart = Token | MermaidMarker;

function isMermaidMarker(part: MermaidPart): part is MermaidMarker {
  return "mermaid" in part;
}

function tokenHasMermaid(token: Token): boolean {
  if (token.type === "code" && isMermaidLanguage((token as Tokens.Code).lang)) return true;
  if (token.type === "list") {
    return (token as Tokens.List).items.some((item) => item.tokens.some(tokenHasMermaid));
  }
  const childTokens = (token as { tokens?: Token[] }).tokens;
  return Array.isArray(childTokens) ? childTokens.some(tokenHasMermaid) : false;
}

function splitMermaidTokens(tokens: Token[]): MermaidPart[] {
  const parts: MermaidPart[] = [];
  for (const token of tokens) {
    if (!tokenHasMermaid(token)) {
      parts.push(token);
      continue;
    }
    if (token.type === "code") {
      parts.push({ mermaid: true, code: (token as Tokens.Code).text });
      continue;
    }
    if (token.type === "blockquote") {
      const quote = token as Tokens.Blockquote;
      let run: Token[] = [];
      const flushQuote = () => {
        if (!run.length) return;
        parts.push({ ...quote, tokens: run });
        run = [];
      };
      for (const part of splitMermaidTokens(quote.tokens)) {
        if (isMermaidMarker(part)) {
          flushQuote();
          parts.push(part);
        } else {
          run.push(part);
        }
      }
      flushQuote();
      continue;
    }
    if (token.type === "list") {
      const list = token as Tokens.List;
      let currentItems: Tokens.ListItem[] = [];
      let currentStart = list.start;
      const flushList = () => {
        if (!currentItems.length) return;
        parts.push({ ...list, start: currentStart, items: currentItems });
        currentItems = [];
      };
      for (let itemIndex = 0; itemIndex < list.items.length; itemIndex += 1) {
        const item = list.items[itemIndex];
        const itemParts = splitMermaidTokens(item.tokens);
        if (!itemParts.some(isMermaidMarker)) {
          currentItems.push(item);
          continue;
        }
        let itemTokens: Token[] = [];
        for (let partIndex = 0; partIndex < itemParts.length; partIndex += 1) {
          const part = itemParts[partIndex];
          if (!isMermaidMarker(part)) {
            itemTokens.push(part);
            continue;
          }
          if (itemTokens.length) {
            currentItems.push({ ...item, tokens: itemTokens });
            itemTokens = [];
          }
          flushList();
          parts.push(part);
          const hasFollowingTokens = itemParts
            .slice(partIndex + 1)
            .some((itemPart) => !isMermaidMarker(itemPart));
          currentStart =
            list.ordered && typeof list.start === "number"
              ? list.start + itemIndex + (hasFollowingTokens ? 0 : 1)
              : list.start;
        }
        if (itemTokens.length) currentItems.push({ ...item, tokens: itemTokens });
      }
      flushList();
      continue;
    }
    const childTokens = (token as { tokens?: Token[] }).tokens;
    if (Array.isArray(childTokens)) {
      let run: Token[] = [];
      const flush = () => {
        if (!run.length) return;
        parts.push({ ...token, tokens: run } as Token);
        run = [];
      };
      for (const part of splitMermaidTokens(childTokens)) {
        if (isMermaidMarker(part)) {
          flush();
          parts.push(part);
        } else {
          run.push(part);
        }
      }
      flush();
      continue;
    }
    parts.push(token);
  }
  return parts;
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
  const imageFallbackPaths = new Set<string>();
  const headingSlugs = new UniqueIdAllocator("md-h-");
  const idMarker = createMarkupNonce();
  let taskIndex = 0;

  try {
    const { body, footnotes } = preprocessFootnotesAndDetails(bounded, idMarker);
    const lexer = new DepthLimitedLexer({ gfm: true });
    const tokens = lexer.lex(body);

    const docMarked = new Marked({ gfm: true });
    docMarked.use({
      renderer: {
        html(token: Tokens.HTML | Tokens.Tag) {
          return stripRawHtmlDecorations(token.text, idMarker);
        },
        heading(token: Tokens.Heading) {
          const text = this.parser.parseInline(token.tokens);
          const base = slugifyHeadingBase(renderedInlineText(text)) || "section";
          const id = headingSlugs.allocate(base);
          return `<h${token.depth} ${ID_MARKER_ATTR}="${idMarker}" id="${id}">${text}</h${token.depth}>\n`;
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
            return `<li class="md-task"><span ${TASK_MARKER_ATTR}="${TASK_MARKER_VALUE}" id="md-task-${idx}" class="${cls}">${sr}</span><span class="md-task-body">${inner}</span></li>\n`;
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
          const absoluteHref = href.startsWith("/");
          const resolved = resolveSandboxPath(options.basePath, href);
          imagePaths.add(resolved);
          if (absoluteHref) imageFallbackPaths.add(resolved);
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
    const imageOptions = {
      basePath: options.basePath,
      resolvedImages: options.resolvedImages,
      imagePaths,
      fallbackPaths: imageFallbackPaths,
    };
    const flush = () => {
      if (!batch.length) return;
      const list = Object.assign(batch, { links: tokens.links });
      const rawHtml = docMarked.parser(list as TokensList);
      const html = sanitizeDocumentHtml(
        rawHtml,
        Boolean(options.interactiveTasks),
        imageOptions,
        idMarker,
      );
      if (html.trim()) segments.push({ kind: "html", html });
      batch = [];
    };

    for (const part of splitMermaidTokens(tokens)) {
      if (isMermaidMarker(part)) {
        flush();
        segments.push({ kind: "mermaid", code: part.code });
        continue;
      }
      batch.push(part);
    }
    flush();

    if (footnotes.length > 0) {
      const items = footnotes
        .map((fn) => {
          const inlineTokens = lexer.inlineTokens(fn.text);
          const rendered = docMarked.Parser.parseInline(inlineTokens, docMarked.defaults);
          const backlinks = fn.refIds
            .map((id) => `<a class="md-fn-back" href="#${id}" title="Back to reference">↩</a>`)
            .join(" ");
          return `<li ${ID_MARKER_ATTR}="${idMarker}" id="md-fn-${fn.slug}">${rendered} ${backlinks}</li>`;
        })
        .join("\n");
      const footerHtml = sanitizeDocumentHtml(
        `<section class="md-footnotes"><hr><ol class="md-footnotes-list">${items}</ol></section>`,
        false,
        imageOptions,
        idMarker,
      );
      if (footerHtml.trim()) segments.push({ kind: "html", html: footerHtml });
    }

    return {
      truncated,
      segments,
      imagePaths: [...imagePaths],
      imageFallbackPaths: [...imageFallbackPaths],
    };
  } catch {
    return {
      truncated,
      fallbackText: bounded,
      segments: [],
      imagePaths: [],
      imageFallbackPaths: [],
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
    const fragment = trimmed.slice(1);
    if (!fragment || !fragment.trim()) return;
    const target = findMarkdownAnchorTarget(options.container, fragment);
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
    const rawAnchor = hashIndex >= 0 ? trimmed.slice(hashIndex + 1) : undefined;
    const beforeHash = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;
    const queryIndex = beforeHash.indexOf("?");
    const filePart = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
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
