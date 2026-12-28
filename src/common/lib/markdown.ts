import type { MouseEvent } from "react";
import DOMPurify from "dompurify";
import { Lexer, Marked, type MarkedOptions, type Token, type TokensList } from "marked";
import { openUrl } from "../platform";

// Rendered markdown comes from untrusted sources (unsigned release notes or sandbox files). Keep the allowlist restricted to README-style markup so generic HTML sanitizing cannot admit forms, form controls, inline styles, or images that could spoof prompts inside the trusted webview.
const ALLOWED_TAGS = [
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

const FORBID_TAGS = ["style", "form", "input", "button", "select", "textarea", "img", "svg"];

export const MAX_MARKDOWN_LENGTH = 250_000;

// `marked` recurses once per nested block container (`blockTokens`) and once per nested inline construct (`inlineTokens`). Either path can exhaust the JS call stack or stall the webview on a few kilobytes of repeated markers. Exceeding either limit aborts lexing so callers fall back to plain text instead of crashing.
const MAX_BLOCK_DEPTH = 16;
const MAX_INLINE_DEPTH = 32;

const MARKDOWN_EXTENSION = /\.(?:md|markdown|mdown|mkd|mkdn)$/i;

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

export function isMarkdownPath(path: string): boolean {
  return MARKDOWN_EXTENSION.test(path);
}

export function renderMarkdown(source: string, maxLength = MAX_MARKDOWN_LENGTH): RenderedMarkdown {
  const truncated = source.length > maxLength;
  const bounded = truncated ? source.slice(0, maxLength) : source;
  try {
    const html = DOMPurify.sanitize(boundedMarked.parse(bounded, { async: false }), {
      ALLOWED_TAGS,
      ALLOWED_ATTR: ["href"],
      // ALLOWED_ATTR does not cover these attribute families: DOMPurify admits any data-* or aria-* attribute, with an unfiltered value, unless the corresponding flag is disabled.
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
      FORBID_TAGS,
      FORBID_ATTR: ["style"],
    });
    // Code blocks are scrollable; keep them keyboard-reachable without adding tabindex to the sanitizer's global attribute allowlist.
    const focusableHtml = html.replaceAll("<pre>", '<pre tabindex="0">');
    return { kind: "html", html: focusableHtml, truncated };
  } catch {
    return { kind: "text", text: bounded, truncated };
  }
}

// Any anchor that keeps its default action replaces the running app, so every link is intercepted; only absolute http(s) targets leave for the system browser, while relative, protocol-relative, fragment, empty, and mailto links stay inert.
export function handleMarkdownLinkClick(event: MouseEvent<HTMLElement>) {
  const anchor = (event.target as HTMLElement).closest("a");
  if (!anchor) return;
  event.preventDefault();
  const href = anchor.getAttribute("href");
  if (href === null || !/^https?:\/\//i.test(href)) return;
  try {
    const url = new URL(href, window.location.href);
    if (url.protocol !== "http:" && url.protocol !== "https:") return;
    void openUrl(url.href).catch(() => {});
  } catch {
    // A malformed link cannot be handed to the opener; it stays inert.
  }
}
