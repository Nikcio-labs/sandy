import type { MouseEvent } from "react";
import DOMPurify from "dompurify";
import { Lexer, Marked, type MarkedOptions, type Token, type Tokens, type TokensList } from "marked";
import { openUrl } from "../platform";
import { highlightCode } from "./highlight";

// Rendered markdown comes from untrusted sources (unsigned release notes or sandbox files). Restrict the allowlist to README-style markup so generic HTML sanitizing cannot admit forms, inline styles, or active content inside the trusted webview.
const STRICT_ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "ul", "ol", "li",
  "strong", "em", "del", "code", "pre", "blockquote", "a",
  "table", "thead", "tbody", "tr", "th", "td",
];
const DOCUMENT_ALLOWED_TAGS = [
  ...STRICT_ALLOWED_TAGS,
  "div", "span", "img", "sup", "sub", "details", "summary", "section",
];
const STRICT_FORBID_TAGS = ["style", "form", "input", "button", "select", "textarea", "img", "svg"];
const DOCUMENT_FORBID_TAGS = [
  "style", "form", "input", "button", "select", "textarea", "svg", "script", "iframe", "object", "embed",
];

export const MAX_MARKDOWN_LENGTH = 250_000;
const MAX_BLOCK_DEPTH = 16;
const MAX_INLINE_DEPTH = 32;

const MARKDOWN_EXTENSION = /\.(?:md|markdown|mdown|mkd|mkdn)$/i;
const ALLOWED_CLASS_NAMES = new Set([
  "md-task", "md-check", "md-checked", "md-task-body", "md-align-left", "md-align-center", "md-align-right",
  "md-img", "md-img-fallback", "md-codeblock", "md-code-lang", "md-table-wrap",
  "md-fnref", "md-footnotes", "md-footnotes-list", "md-fn-back", "sr-only",
  "hl-diff-hunk", "hl-diff-meta", "hl-diff-add", "hl-diff-del",
  "hl-comment", "hl-tag", "hl-string", "hl-attr", "hl-keyword", "hl-number",
]);
const SAFE_DOCUMENT_ID = /^md-(?:h-[\p{L}\p{N}-]+|task-\d+|fn-[\p{L}\p{N}-]+|fnref-[\p{L}\p{N}-]+)$/u;
const TASK_LINE_PATTERN = /^([ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[)([ xX])(\])(?=[ \t]+\S)/;
const TASK_MARKER_ATTR = "data-md-task";
const ID_MARKER_ATTR = "data-md-id";
const IMG_MARKER_ATTR = "data-md-img";
const RESERVED_TASK_CLASSES = new Set(["md-check", "md-checked"]);

let nonceCounter = 0;
function createMarkupNonce(): string {
  nonceCounter += 1;
  const rand =
    typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function"
      ? crypto.getRandomValues(new Uint32Array(1))[0].toString(36)
      : Math.floor(Math.random() * 0xffffffff).toString(36);
  return `n${nonceCounter}-${rand}`;
}

const escapeAttr = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const isExternalUrl = (url: string) => /^https?:\/\//i.test(url);
const isHttpsUrl = (url: string) => /^https:\/\//i.test(url);
const isInertScheme = (url: string) => url.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(url);

function stripBlockquotePrefix(text: string): { prefix: string; content: string; depth: number } {
  let i = 0, depth = 0;
  while (i < text.length) {
    let probe = i, col = 0;
    while (probe < text.length && (text[probe] === " " || text[probe] === "\t") && col <= 3) {
      col += text[probe] === "\t" ? 4 - (col % 4) : 1;
      probe += 1;
    }
    if (text[probe] !== ">" || col > 3) break;
    depth += 1;
    i = probe + 1;
    if (text[i] === " " || text[i] === "\t") i += 1;
  }
  return { prefix: text.slice(0, i), content: text.slice(i), depth };
}

function indentColumns(text: string): number {
  let col = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === " ") col += 1;
    else if (text[i] === "\t") col += 4 - (col % 4);
    else break;
  }
  return col;
}

interface ScannedLine {
  text: string;
  ending: string;
  prefix: string;
  content: string;
  depth: number;
  skip: boolean;
}

function scanMarkdownLines(source: string): ScannedLine[] {
  const result: ScannedLine[] = [];
  const rawLines: { text: string; ending: string }[] = [];
  const re = /\r\n|\r|\n/g;
  let start = 0, match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    rawLines.push({ text: source.slice(start, match.index), ending: match[0] });
    start = match.index + match[0].length;
  }
  if (start < source.length || !rawLines.length) rawLines.push({ text: source.slice(start), ending: "" });

  let fence: { char: string; len: number; depth: number } | null = null;
  let htmlClose: string | null = null;
  let inFootnoteDef = false;
  const listIndents = new Map<number, number[]>();

  for (const raw of rawLines) {
    const { prefix, content, depth } = stripBlockquotePrefix(raw.text);
    for (const key of listIndents.keys()) if (key > depth) listIndents.delete(key);
    const push = (skip: boolean) => result.push({ ...raw, prefix, content, depth, skip });

    if (inFootnoteDef) {
      if (/^(?: {2,}|\t)/.test(content)) {
        push(true);
        continue;
      }
      inFootnoteDef = false;
    }
    if (fence) {
      if (depth >= fence.depth) {
        push(true);
        const body = content.replace(/^ {0,3}/, "");
        let run = 0;
        while (body[run] === fence.char) run += 1;
        if (run >= fence.len && body.slice(run).trim() === "") fence = null;
        continue;
      }
      fence = null;
    }
    if (htmlClose) {
      push(true);
      if (raw.text.toLowerCase().includes(htmlClose)) htmlClose = null;
      continue;
    }

    const stripped = content.replace(/^ {0,3}/, "");
    if (stripped[0] === "`" || stripped[0] === "~") {
      let len = 0;
      while (stripped[len] === stripped[0]) len += 1;
      if (len >= 3 && (stripped[0] !== "`" || !stripped.slice(len).includes("`"))) {
        fence = { char: stripped[0], len, depth };
        push(true);
        continue;
      }
    }
    const rawHtml = /^<(pre|script|style|textarea)(?:\s|>|$)/i.exec(stripped);
    if (rawHtml) {
      const close = `</${rawHtml[1].toLowerCase()}>`;
      push(true);
      if (!raw.text.toLowerCase().includes(close)) htmlClose = close;
      continue;
    }
    if (stripped.startsWith("<!--")) {
      push(true);
      if (!raw.text.includes("-->")) htmlClose = "-->";
      continue;
    }
    if (!content.trim()) {
      push(false);
      continue;
    }

    const stack = listIndents.get(depth) ?? [];
    const indent = indentColumns(content);
    while (stack.length && indent < stack[stack.length - 1]) stack.pop();
    listIndents.set(depth, stack);
    if (indent >= (stack.length ? stack[stack.length - 1] : 0) + 4) {
      push(true);
      continue;
    }
    if (/^ {0,3}\[\^([^\s\]]+)\]:/.test(content)) {
      inFootnoteDef = true;
      push(true);
      continue;
    }

    push(false);
    const listMatch = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$)/.exec(content);
    if (listMatch) stack.push(indentColumns(listMatch[0].replace(/[^\t ]/g, " ")));
  }
  return result;
}

function preprocessDetails(source: string): string {
  if (!/<\/?(?:details|summary)\b/i.test(source)) return source;
  const out: string[] = [];
  let inDetails = false;
  for (const line of scanMarkdownLines(source)) {
    if (line.skip) {
      out.push(line.text);
      continue;
    }
    const blankPrefix = line.depth > 0 ? line.prefix.replace(/[ \t]+$/, "") : "";
    const listPrefixMatch = /^(?:[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+|[ \t]+)/.exec(line.content);
    const itemPrefix = listPrefixMatch ? listPrefixMatch[0] : "";
    const contPrefix = line.prefix + " ".repeat(itemPrefix.length);
    const body = line.content.slice(itemPrefix.length);
    const opensDetails = /^<details(?:\s+[^>]*)?>/i.test(body);
    const closesDetails = /^<\/details>\s*$/i.test(body);
    const startsSummary = /^<summary(?:\s+[^>]*)?>/i.test(body);
    const closesSummary = /^<\/summary>\s*$/i.test(body);

    if (opensDetails || (inDetails && startsSummary)) {
      if (opensDetails) inDetails = true;
      const summaryClose = /<\/summary>/i.exec(body);
      if (summaryClose) {
        const end = summaryClose.index + summaryClose[0].length;
        out.push(line.prefix + itemPrefix + body.slice(0, end), blankPrefix);
        const rest = body.slice(end).trimStart();
        if (rest) out.push(contPrefix + rest);
      } else {
        out.push(line.text);
        if (!opensDetails) out.push(blankPrefix);
      }
      if (/<\/details>/i.test(body)) inDetails = false;
      continue;
    }
    if (inDetails && closesSummary) {
      out.push(line.text, blankPrefix);
      continue;
    }
    if (inDetails && closesDetails) {
      out.push(blankPrefix, line.text, blankPrefix);
      inDetails = false;
      continue;
    }
    out.push(line.text);
    if (closesDetails) inDetails = false;
  }
  return out.join("\n");
}

export function toggleMarkdownTask(source: string, taskIndex: number): string {
  const scanned = scanMarkdownLines(source);
  let seen = 0;
  for (let i = 0; i < scanned.length; i += 1) {
    const line = scanned[i];
    const match = !line.skip ? TASK_LINE_PATTERN.exec(line.content) : null;
    if (!match) continue;
    if (seen++ === taskIndex) {
      const next = match[2] === " " ? "x" : " ";
      scanned[i] = { ...line, text: `${line.prefix}${match[1]}${next}${match[3]}${line.content.slice(match[0].length)}` };
      return scanned.map((item) => `${item.text}${item.ending}`).join("");
    }
  }
  return source;
}

class DepthLimitedLexer extends Lexer {
  private blockDepth = 0;
  private inlineDepth = 0;

  override blockTokens(src: string, tokens?: Token[], lastParagraphClipped?: boolean): Token[];
  override blockTokens(src: string, tokens?: TokensList, lastParagraphClipped?: boolean): TokensList;
  override blockTokens(src: string, tokens?: Token[] | TokensList, lastParagraphClipped?: boolean): Token[] | TokensList {
    if (++this.blockDepth > MAX_BLOCK_DEPTH) throw new Error("Markdown exceeds maximum block nesting depth");
    try {
      return super.blockTokens(src, tokens as Token[], lastParagraphClipped);
    } finally {
      this.blockDepth -= 1;
    }
  }

  override inlineTokens(src: string, tokens?: Token[]): Token[] {
    if (++this.inlineDepth > MAX_INLINE_DEPTH) throw new Error("Markdown exceeds maximum inline nesting depth");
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

export type MarkdownSegment = { kind: "html"; html: string } | { kind: "mermaid"; code: string };

export interface ParsedMarkdownDocument {
  truncated: boolean;
  fallbackText?: string;
  segments: MarkdownSegment[];
  imagePaths: string[];
  imageFallbackPaths: string[];
}

export const isMarkdownPath = (path: string) => MARKDOWN_EXTENSION.test(path);

function stripHtmlTagsLinear(text: string): string {
  let out = "", i = 0;
  while (i < text.length) {
    const open = text.indexOf("<", i);
    if (open === -1) return out + text.slice(i);
    out += text.slice(i, open);
    const close = text.indexOf(">", open + 1);
    if (close === -1) return out + text.slice(open);
    i = close + 1;
  }
  return out;
}

const slugifyHeadingBase = (text: string) =>
  stripHtmlTagsLinear(text).toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-").replace(/-+/g, "-");

export const slugifyHeading = (text: string) => slugifyHeadingBase(text) || "section";

function makeIdAllocator(prefix = "") {
  const used = new Set<string>();
  const nextSuffix = new Map<string, number>();
  return (base: string): string => {
    const key = base || "section";
    let suffix = nextSuffix.get(key) ?? 0;
    let id = `${prefix}${suffix === 0 ? key : `${key}-${suffix}`}`;
    while (used.has(id)) id = `${prefix}${key}-${++suffix}`;
    used.add(id);
    nextSuffix.set(key, suffix + 1);
    return id;
  };
}

export function findMarkdownAnchorTarget(container: ParentNode, fragment: string): HTMLElement | null {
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
  return base ? allIds.find((node) => node.id === `md-h-${base}`) ?? null : null;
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

function truncateMarkdown(source: string, maxLength: number) {
  if (source.length <= maxLength) return { bounded: source, truncated: false };
  let end = Math.max(0, maxLength);
  if (end > 0 && source.charCodeAt(end - 1) >= 0xd800 && source.charCodeAt(end - 1) <= 0xdbff) end -= 1;
  return { bounded: source.slice(0, end), truncated: true };
}

export function renderMarkdown(source: string, maxLength = MAX_MARKDOWN_LENGTH): RenderedMarkdown {
  const { bounded, truncated } = truncateMarkdown(source, maxLength);
  try {
    const html = DOMPurify.sanitize(boundedMarked.parse(bounded, { async: false }), {
      ALLOWED_TAGS: STRICT_ALLOWED_TAGS,
      ALLOWED_ATTR: ["href"],
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
      FORBID_TAGS: STRICT_FORBID_TAGS,
      FORBID_ATTR: ["style"],
    });
    return { kind: "html", html: html.replaceAll("<pre>", '<pre tabindex="0">'), truncated };
  } catch {
    return { kind: "text", text: bounded, truncated };
  }
}

function sanitizeDocumentHtml(
  rawHtml: string,
  nonce: string,
  interactiveTasks: boolean,
  imageOptions: {
    basePath?: string;
    resolvedImages?: ReadonlyMap<string, string | null>;
    imagePaths: Set<string>;
    fallbackPaths: Set<string>;
  },
): string {
  const clean = DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS: DOCUMENT_ALLOWED_TAGS,
    ALLOWED_ATTR: [
      "href", "src", "alt", "title", "id", "class", "tabindex", "start", "open",
      "referrerpolicy", "loading", TASK_MARKER_ATTR, ID_MARKER_ATTR, IMG_MARKER_ATTR,
    ],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    FORBID_TAGS: DOCUMENT_FORBID_TAGS,
    FORBID_ATTR: ["style"],
  });
  const doc = new DOMParser().parseFromString(clean, "text/html");
  for (const el of doc.body.querySelectorAll("*")) {
    const taskMarker = el.getAttribute(TASK_MARKER_ATTR);
    const idMarker = el.getAttribute(ID_MARKER_ATTR);
    const imgMarker = el.getAttribute(IMG_MARKER_ATTR);
    el.removeAttribute(TASK_MARKER_ATTR);
    el.removeAttribute(ID_MARKER_ATTR);
    el.removeAttribute(IMG_MARKER_ATTR);

    const id = el.getAttribute("id");
    const isTask =
      taskMarker === nonce && el.tagName === "SPAN" && id !== null && /^md-task-\d+$/.test(id) && el.classList.contains("md-check");
    if (id !== null && (!SAFE_DOCUMENT_ID.test(id) || (!isTask && idMarker !== nonce))) el.removeAttribute("id");

    const cls = el.getAttribute("class");
    if (cls !== null) {
      const kept = cls.split(/\s+/).filter((t) => ALLOWED_CLASS_NAMES.has(t) && (isTask || !RESERVED_TASK_CLASSES.has(t)));
      if (kept.length) el.setAttribute("class", kept.join(" "));
      else el.removeAttribute("class");
    }
    if (el.hasAttribute("open") && el.tagName !== "DETAILS") el.removeAttribute("open");

    if (el.tagName === "IMG") {
      const src = el.getAttribute("src")?.trim() ?? "";
      const alt = el.getAttribute("alt") ?? "";
      if (src.startsWith("data:image/") || isHttpsUrl(src)) {
        el.setAttribute("class", "md-img");
        if (isHttpsUrl(src)) {
          el.setAttribute("referrerpolicy", "no-referrer");
          el.setAttribute("loading", "lazy");
        } else {
          el.removeAttribute("referrerpolicy");
          el.removeAttribute("loading");
        }
        continue;
      }
      if (src && imageOptions.basePath && !isExternalUrl(src) && !isInertScheme(src)) {
        const resolved = resolveSandboxPath(imageOptions.basePath, src);
        imageOptions.imagePaths.add(resolved);
        if (src.startsWith("/")) imageOptions.fallbackPaths.add(resolved);
        const dataUrl = imageOptions.resolvedImages?.get(resolved);
        if (dataUrl?.startsWith("data:image/")) {
          el.setAttribute("src", dataUrl);
          el.setAttribute("class", "md-img");
          el.removeAttribute("referrerpolicy");
          el.removeAttribute("loading");
          continue;
        }
        const span = doc.createElement("span");
        span.className = "md-img-fallback";
        span.textContent =
          dataUrl === null ? (alt ? `Image unavailable: ${alt}` : "Image unavailable") : alt ? `Loading image: ${alt}` : "Loading image…";
        el.replaceWith(span);
        continue;
      }
      if (imgMarker === nonce) {
        const span = doc.createElement("span");
        span.className = "md-img-fallback";
        span.textContent = !src || isExternalUrl(src) || isInertScheme(src) ? (alt ? `Image blocked: ${alt}` : "Image blocked") : alt || "Image";
        el.replaceWith(span);
      } else {
        el.remove();
      }
      continue;
    }

    el.removeAttribute("referrerpolicy");
    el.removeAttribute("loading");
    if (el.getAttribute("tabindex") !== null && el.getAttribute("tabindex") !== "0") el.removeAttribute("tabindex");
    if (interactiveTasks && isTask) {
      el.setAttribute("role", "checkbox");
      el.setAttribute("aria-checked", el.classList.contains("md-checked") ? "true" : "false");
      el.setAttribute("aria-label", "Toggle task");
      el.setAttribute("tabindex", "0");
    }
  }
  return doc.body.innerHTML;
}

type MermaidPart = Token | { mermaid: true; code: string };
const isMermaidMarker = (p: MermaidPart): p is { mermaid: true; code: string } => "mermaid" in p;
const isMermaidCode = (t: Token): t is Tokens.Code =>
  t.type === "code" && ((t as Tokens.Code).lang ?? "").trim().split(/\s+/)[0]?.toLowerCase() === "mermaid";
const hasMermaid = (t: Token): boolean =>
  isMermaidCode(t) ||
  (t.type === "list"
    ? (t as Tokens.List).items.some((item) => item.tokens.some(hasMermaid))
    : Array.isArray((t as { tokens?: Token[] }).tokens) && (t as { tokens: Token[] }).tokens.some(hasMermaid));

function splitMermaidTokens(tokens: Token[]): MermaidPart[] {
  const parts: MermaidPart[] = [];
  for (const token of tokens) {
    if (!hasMermaid(token)) parts.push(token);
    else if (isMermaidCode(token)) parts.push({ mermaid: true, code: token.text });
    else if (token.type === "list") {
      const list = token as Tokens.List;
      let items: Tokens.ListItem[] = [], start = list.start;
      const flushList = () => {
        if (items.length) parts.push({ ...list, start, items });
        items = [];
      };
      list.items.forEach((item, idx) => {
        const sub = splitMermaidTokens(item.tokens);
        if (!sub.some(isMermaidMarker)) return void items.push(item);
        let itemTokens: Token[] = [];
        sub.forEach((part, partIdx) => {
          if (!isMermaidMarker(part)) return void itemTokens.push(part);
          if (itemTokens.length) items.push({ ...item, tokens: itemTokens });
          itemTokens = [];
          flushList();
          parts.push(part);
          if (list.ordered && typeof list.start === "number") {
            start = list.start + idx + (sub.slice(partIdx + 1).some((p) => !isMermaidMarker(p)) ? 0 : 1);
          }
        });
        if (itemTokens.length) items.push({ ...item, tokens: itemTokens });
      });
      flushList();
    } else if (Array.isArray((token as { tokens?: Token[] }).tokens)) {
      let run: Token[] = [];
      const flush = () => {
        if (run.length) parts.push({ ...token, tokens: run } as Token);
        run = [];
      };
      for (const part of splitMermaidTokens((token as { tokens: Token[] }).tokens)) {
        if (isMermaidMarker(part)) {
          flush();
          parts.push(part);
        } else run.push(part);
      }
      flush();
    } else parts.push(token);
  }
  return parts;
}

export function parseMarkdownDocument(
  source: string,
  options: { basePath?: string; resolvedImages?: ReadonlyMap<string, string | null>; interactiveTasks?: boolean; maxLength?: number } = {},
): ParsedMarkdownDocument {
  const { bounded, truncated } = truncateMarkdown(source, options.maxLength ?? MAX_MARKDOWN_LENGTH);
  const imagePaths = new Set<string>(), imageFallbackPaths = new Set<string>();
  const allocHeading = makeIdAllocator("md-h-"), allocFnSlug = makeIdAllocator(), allocFnRef = makeIdAllocator("md-fnref-");
  const definitions = new Map<string, string>();
  const usedFootnotes = new Map<string, { slug: string; num: number; text: string; refIds: string[] }>();
  const nonce = createMarkupNonce();
  let footnoteCounter = 1, taskIndex = 0;

  try {
    const docMarked = new Marked({ gfm: true });
    docMarked.use({
      extensions: [
        {
          name: "footnoteDef",
          level: "block",
          start: (src: string) => src.match(/^ {0,3}\[\^[^\s[\]]+\]:/m)?.index,
          tokenizer(src: string) {
            const m = /^ {0,3}\[\^([^\s[\]]+)\]:[ \t]*(.*(?:\n(?: {2,}|\t).*)*)(?:\n|$)/.exec(src);
            if (!m) return undefined;
            definitions.set(m[1], m[2].replace(/\n(?: {1,4}|\t)/g, "\n").trim());
            return { type: "footnoteDef", raw: m[0] };
          },
          renderer: () => "",
        },
        {
          name: "footnoteRef",
          level: "inline",
          start: (src: string) => (definitions.size ? src.indexOf("[^") : undefined),
          tokenizer(src: string) {
            if (!definitions.size) return undefined;
            const m = /^\[\^([^\s[\]]+)\]/.exec(src);
            return m ? { type: "footnoteRef", raw: m[0], label: m[1] } : undefined;
          },
          renderer(token) {
            const label = String(token.label ?? "");
            const def = definitions.get(label);
            if (def === undefined) return token.raw;
            let entry = usedFootnotes.get(label);
            if (!entry) {
              entry = { slug: allocFnSlug(slugifyHeading(label)), num: footnoteCounter++, text: def, refIds: [] };
              usedFootnotes.set(label, entry);
            }
            const refId = allocFnRef(entry.slug);
            entry.refIds.push(refId);
            return `<sup class="md-fnref"><a ${ID_MARKER_ATTR}="${nonce}" id="${refId}" href="#md-fn-${entry.slug}">[${entry.num}]</a></sup>`;
          },
        },
      ],
      renderer: {
        heading(token: Tokens.Heading) {
          const html = this.parser.parseInline(token.tokens);
          const doc = new DOMParser().parseFromString(html, "text/html");
          const plain = [...doc.body.childNodes]
            .map((n) => (n.nodeType === 1 && (n as Element).tagName === "IMG" ? (n as Element).getAttribute("alt") ?? "" : n.textContent ?? ""))
            .join("");
          return `<h${token.depth} ${ID_MARKER_ATTR}="${nonce}" id="${allocHeading(slugifyHeadingBase(plain) || "section")}">${html}</h${token.depth}>\n`;
        },
        code(token: Tokens.Code) {
          const lang = (token.lang ?? "").trim().split(/\s+/)[0] ?? "";
          const label = lang ? `<span class="md-code-lang">${escapeAttr(lang)}</span>` : "";
          return `<div class="md-codeblock">${label}<pre tabindex="0"><code>${highlightCode(token.text, lang)}</code></pre></div>\n`;
        },
        listitem(token: Tokens.ListItem) {
          if (!token.task) return `<li>${this.parser.parse(token.tokens)}</li>\n`;
          const inner = this.parser.parse(token.tokens).replace(/^<p>([\s\S]*?)<\/p>\n?/, "$1");
          const sr = options.interactiveTasks ? "" : `<span class="sr-only">${token.checked ? "Checked: " : "Unchecked: "}</span>`;
          return `<li class="md-task"><span ${TASK_MARKER_ATTR}="${nonce}" id="md-task-${taskIndex++}" class="${token.checked ? "md-check md-checked" : "md-check"}">${sr}</span><span class="md-task-body">${inner}</span></li>\n`;
        },
        table(token: Tokens.Table) {
          const align = (a: "center" | "left" | "right" | null) => (a ? ` class="md-align-${a}"` : "");
          const header = token.header.map((c, i) => `<th${align(token.align[i] ?? null)}>${this.parser.parseInline(c.tokens)}</th>`).join("");
          const body = token.rows
            .map((r) => `<tr>${r.map((c, i) => `<td${align(token.align[i] ?? null)}>${this.parser.parseInline(c.tokens)}</td>`).join("")}</tr>\n`)
            .join("");
          return `<div class="md-table-wrap"><table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></div>\n`;
        },
        image(token: Tokens.Image) {
          return `<img ${IMG_MARKER_ATTR}="${nonce}" src="${escapeAttr(token.href ?? "")}" alt="${escapeAttr(token.text ?? "")}">`;
        },
      },
    });

    const lexer = new DepthLimitedLexer(docMarked.defaults);
    const tokens = lexer.lex(preprocessDetails(bounded));
    const segments: MarkdownSegment[] = [];
    const imageOptions = { basePath: options.basePath, resolvedImages: options.resolvedImages, imagePaths, fallbackPaths: imageFallbackPaths };
    let batch: Token[] = [];
    const flush = () => {
      if (!batch.length) return;
      const html = sanitizeDocumentHtml(
        docMarked.parser(Object.assign(batch, { links: tokens.links }) as TokensList),
        nonce,
        Boolean(options.interactiveTasks),
        imageOptions,
      );
      if (html.trim()) segments.push({ kind: "html", html });
      batch = [];
    };

    for (const part of splitMermaidTokens(tokens)) {
      if (isMermaidMarker(part)) {
        flush();
        segments.push({ kind: "mermaid", code: part.code });
      } else batch.push(part);
    }
    flush();

    if (usedFootnotes.size) {
      const items = [...usedFootnotes.values()]
        .map((fn) => {
          const rendered = docMarked.Parser.parseInline(lexer.inlineTokens(fn.text), docMarked.defaults);
          const backlinks = fn.refIds.map((id) => `<a class="md-fn-back" href="#${id}" title="Back to reference">↩</a>`).join(" ");
          return `<li ${ID_MARKER_ATTR}="${nonce}" id="md-fn-${fn.slug}">${rendered} ${backlinks}</li>`;
        })
        .join("\n");
      const footerHtml = sanitizeDocumentHtml(
        `<section class="md-footnotes"><hr><ol class="md-footnotes-list">${items}</ol></section>`,
        nonce,
        false,
        imageOptions,
      );
      if (footerHtml.trim()) segments.push({ kind: "html", html: footerHtml });
    }

    return { truncated, segments, imagePaths: [...imagePaths], imageFallbackPaths: [...imageFallbackPaths] };
  } catch {
    return { truncated, fallbackText: bounded, segments: [], imagePaths: [], imageFallbackPaths: [] };
  }
}

// Intercept every anchor click so default navigation never replaces the running app; only http(s) URLs open externally while relative sandbox links open in a tab and other schemes stay inert.
export function handleMarkdownLinkClick(
  event: MouseEvent<HTMLElement>,
  options?: { container?: HTMLElement | null; basePath?: string; onOpenFile?: (resolvedPath: string, anchor?: string) => void },
) {
  const anchor = (event.target as HTMLElement).closest("a");
  if (!anchor) return;
  event.preventDefault();
  const href = anchor.getAttribute("href");
  if (!href) return;
  let prefix = 0;
  while (prefix < href.length && href.charCodeAt(prefix) <= 0x20) prefix += 1;
  const trimmed = href.slice(prefix);
  if (!trimmed) return;

  if (trimmed.startsWith("#")) {
    const fragment = trimmed.slice(1);
    const target = options?.container && fragment.trim() ? findMarkdownAnchorTarget(options.container, fragment) : null;
    if (target) {
      target.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
    }
    return;
  }
  if (isExternalUrl(trimmed)) {
    try {
      const url = new URL(trimmed, window.location.href);
      if (url.protocol === "http:" || url.protocol === "https:") void openUrl(url.href).catch(() => {});
    } catch {
      // Malformed external URLs stay inert.
    }
    return;
  }
  if (isInertScheme(trimmed) || !options?.basePath || !options.onOpenFile) return;

  const hashIndex = trimmed.indexOf("#");
  const rawAnchor = hashIndex >= 0 ? trimmed.slice(hashIndex + 1) : undefined;
  const beforeHash = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;
  const queryIndex = beforeHash.indexOf("?");
  const filePart = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
  if (!filePart) return;
  let decodedAnchor = rawAnchor;
  if (rawAnchor) {
    try {
      decodedAnchor = decodeURIComponent(rawAnchor);
    } catch {
      decodedAnchor = rawAnchor;
    }
  }
  options.onOpenFile(resolveSandboxPath(options.basePath, filePart), decodedAnchor || undefined);
}
