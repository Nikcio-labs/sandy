import DOMPurify from "dompurify";
import { Lexer, Marked, type MarkedOptions, type Token, type TokensList } from "marked";

// Release notes are the GitHub release body from the update manifest, which
// the installer signature does not cover. The dialog only needs the markup
// `marked` emits for README-style notes, so generic HTML sanitizing is too
// permissive: its default allowlist keeps forms, form controls, inline styles
// and images, which are enough to render a credential prompt inside the
// trusted update dialog.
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

// GitHub caps release bodies at 125,000 characters; anything larger is
// truncated before lexing so the webview thread stays bounded.
const MAX_RELEASE_NOTES_LENGTH = 125_000;

// `marked` recurses once per nested block container (`blockTokens`) and once
// per nested inline construct (`inlineTokens`). Either path can exhaust the JS
// call stack or stall the webview on a few kilobytes of repeated markers.
// Normal release notes stay well within these limits; exceeding either aborts
// lexing so the dialog falls back to plain text instead of crashing.
const MAX_BLOCK_DEPTH = 16;
const MAX_INLINE_DEPTH = 32;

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
      throw new Error("Release notes exceed maximum block nesting depth");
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
      throw new Error("Release notes exceed maximum inline nesting depth");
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

export type RenderedReleaseNotes =
  | { kind: "html"; html: string }
  | { kind: "text"; text: string };

export function renderReleaseNotes(notes: string): RenderedReleaseNotes {
  const bounded =
    notes.length > MAX_RELEASE_NOTES_LENGTH ? notes.slice(0, MAX_RELEASE_NOTES_LENGTH) : notes;
  try {
    const html = DOMPurify.sanitize(boundedMarked.parse(bounded, { async: false }), {
      ALLOWED_TAGS,
      ALLOWED_ATTR: ["href"],
      // ALLOWED_ATTR does not cover these attribute families: DOMPurify admits
      // any data-* or aria-* attribute, with an unfiltered value, unless the
      // corresponding flag is disabled.
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
      FORBID_TAGS,
      FORBID_ATTR: ["style"],
    });
    // Code blocks are capped and scrollable; keep them keyboard-reachable
    // without adding tabindex to the sanitizer's global attribute allowlist.
    const focusableHtml = html.replaceAll("<pre>", '<pre tabindex="0">');
    return { kind: "html", html: focusableHtml };
  } catch {
    return { kind: "text", text: bounded };
  }
}
