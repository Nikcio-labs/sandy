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
const SAFE_HEADING_ID = /^md-h-[a-z0-9-]+$/;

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
  const baseDir = baseFilePath.slice(0, baseFilePath.lastIndexOf("/")) || "/";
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

function isInertScheme(url: string): boolean {
  return url.startsWith("//") || /^(?:mailto|tel|javascript|vbscript|file):/i.test(url);
}

function sanitizeDocumentHtml(rawHtml: string): string {
  const clean = DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS: DOCUMENT_ALLOWED_TAGS,
    ALLOWED_ATTR: ["href", "src", "alt", "title", "id", "class", "tabindex", "start"],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    FORBID_TAGS: DOCUMENT_FORBID_TAGS,
    FORBID_ATTR: ["style"],
  });
  const doc = new DOMParser().parseFromString(clean, "text/html");
  for (const el of doc.body.querySelectorAll("*")) {
    const id = el.getAttribute("id");
    if (id !== null && !SAFE_HEADING_ID.test(id)) {
      el.removeAttribute("id");
    }
    const cls = el.getAttribute("class");
    if (cls !== null) {
      const kept = cls.split(/\s+/).filter((token) => SAFE_CLASS.test(token));
      if (kept.length) el.setAttribute("class", kept.join(" "));
      else el.removeAttribute("class");
    }
    const tabindex = el.getAttribute("tabindex");
    if (tabindex !== null && tabindex !== "0") {
      el.removeAttribute("tabindex");
    }
    if (el.tagName === "IMG") {
      const src = el.getAttribute("src") ?? "";
      if (!src.startsWith("data:image/")) {
        el.remove();
      }
    }
  }
  return doc.body.innerHTML;
}

export function renderMarkdown(source: string, maxLength = MAX_MARKDOWN_LENGTH): RenderedMarkdown {
  const truncated = source.length > maxLength;
  const bounded = truncated ? source.slice(0, maxLength) : source;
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
    maxLength?: number;
  } = {},
): ParsedMarkdownDocument {
  const maxLength = options.maxLength ?? MAX_MARKDOWN_LENGTH;
  const truncated = source.length > maxLength;
  const bounded = truncated ? source.slice(0, maxLength) : source;
  const imagePaths = new Set<string>();
  const headingCounts = new Map<string, number>();

  try {
    const lexer = new DepthLimitedLexer({ gfm: true });
    const tokens = lexer.lex(bounded);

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
            const inner = this.parser.parse(token.tokens).replace(/^<p>([\s\S]*?)<\/p>\n?/, "$1");
            const cls = token.checked ? "md-check md-checked" : "md-check";
            const state = token.checked ? "Checked: " : "Unchecked: ";
            return `<li class="md-task"><span class="${cls}"><span class="sr-only">${state}</span></span><span class="md-task-body">${inner}</span></li>\n`;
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
          let body = "";
          for (const row of token.rows) {
            let cells = "";
            for (let i = 0; i < row.length; i += 1) {
              cells += `<td${alignClass(token.align[i] ?? null)}>${this.parser.parseInline(row[i].tokens)}</td>`;
            }
            body += `<tr>${cells}</tr>\n`;
          }
          return `<div class="md-table-wrap"><table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></div>\n`;
        },
        image(token: Tokens.Image) {
          const href = token.href ?? "";
          const alt = escapeAttr(token.text ?? "");
          if (href.startsWith("data:image/")) {
            return `<img class="md-img" src="${escapeAttr(href)}" alt="${alt}">`;
          }
          if (!href || isExternalUrl(href) || isInertScheme(href)) {
            const label = token.text ? `External image blocked: ${token.text}` : "External image blocked";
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
      const html = sanitizeDocumentHtml(rawHtml);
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

  if (href.startsWith("#")) {
    if (!options?.container) return;
    let fragment = href.slice(1);
    try {
      fragment = decodeURIComponent(fragment);
    } catch {
      // Keep raw fragment if malformed.
    }
    const targetId = `md-h-${slugifyHeading(fragment)}`;
    const heading = [...options.container.querySelectorAll<HTMLElement>("[id]")].find(
      (node) => node.id === targetId || node.id.startsWith(`${targetId}-`),
    );
    if (heading) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      heading.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    }
    return;
  }

  if (isExternalUrl(href)) {
    try {
      const url = new URL(href, window.location.href);
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      void openUrl(url.href).catch(() => {});
    } catch {
      // A malformed link cannot be handed to the opener; it stays inert.
    }
    return;
  }

  if (isInertScheme(href)) return;

  if (options?.basePath && options.onOpenFile) {
    const hashIndex = href.indexOf("#");
    const filePart = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
    const rawAnchor = hashIndex >= 0 ? href.slice(hashIndex + 1) : undefined;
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
