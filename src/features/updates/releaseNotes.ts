import { Hooks, Lexer, marked, type MarkedOptions, type Token, type TokensList } from "marked";
import DOMPurify from "dompurify";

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

// `marked` recurses once per block container (blockquote, list item) and
// re-tokenizes the container's content at every level, so nesting depth drives
// both stack usage and parse cost. A few thousand markers (`>`, `- `, `1. `)
// in a couple of KB already exhaust the stack, and React turns that render
// throw into a blank window because it unmounts the root. Real notes nest a
// level or two, so refusing to recurse past this depth bounds the parser no
// matter which markers build the nesting, without having to recognize them.
const MAX_BLOCK_DEPTH = 16;

// GitHub caps a release body at 125 KB. Parsing and the sanitized DOM are
// linear in the note, so the dialog never needs to render more than that even
// if a crafted manifest sends a bigger body.
const MAX_NOTES = 125_000;

/**
 * `marked` has no depth limit and cannot be cancelled mid-parse. Throwing from
 * the lexer is how the parse is stopped before it exhausts the stack;
 * `renderReleaseNotes` turns it into plain text.
 */
class DepthLimitExceeded extends Error {}

/** A lexer that stops recursing once block containers nest `MAX_BLOCK_DEPTH` deep. */
class DepthLimitedLexer extends Lexer {
  private depth = 0;

  override blockTokens(src: string, tokens?: Token[], lastParagraphClipped?: boolean): Token[];
  override blockTokens(src: string, tokens?: TokensList, lastParagraphClipped?: boolean): TokensList;
  override blockTokens(
    src: string,
    tokens: Token[] = [],
    lastParagraphClipped = false,
  ): Token[] | TokensList {
    if (this.depth >= MAX_BLOCK_DEPTH) throw new DepthLimitExceeded();
    this.depth += 1;
    try {
      return super.blockTokens(src, tokens, lastParagraphClipped);
    } finally {
      this.depth -= 1;
    }
  }
}

class DepthLimitedHooks extends Hooks {
  override provideLexer(block = this.block) {
    return block ? lexDepthLimited : lexInline;
  }
}

function lexDepthLimited(src: string, options?: MarkedOptions): Token[] {
  return new DepthLimitedLexer(options).lex(src);
}

function lexInline(src: string, options?: MarkedOptions): Token[] {
  return Lexer.lexInline(src, options);
}

/** Escape `notes` as text so the dialog can show a note that is unsafe to parse. */
function asPlainText(notes: string): string {
  const element = document.createElement("div");
  element.textContent = notes;
  return element.innerHTML;
}

export function renderReleaseNotes(notes: string): string {
  const bounded = notes.slice(0, MAX_NOTES);
  try {
    return DOMPurify.sanitize(
      marked.parse(bounded, { async: false, hooks: new DepthLimitedHooks() }),
      {
        ALLOWED_TAGS,
        ALLOWED_ATTR: ["href"],
        // ALLOWED_ATTR does not cover these attribute families: DOMPurify admits
        // any data-* or aria-* attribute, with an unfiltered value, unless the
        // corresponding flag is disabled.
        ALLOW_DATA_ATTR: false,
        ALLOW_ARIA_ATTR: false,
        FORBID_TAGS,
        FORBID_ATTR: ["style"],
      },
    );
  } catch {
    // A parser failure must never escape render: React unmounts the whole app
    // window when a render throws, and these notes are unverified manifest data.
    return asPlainText(bounded);
  }
}
