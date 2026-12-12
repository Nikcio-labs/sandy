import DOMPurify from "dompurify";
import { marked } from "marked";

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

export function renderReleaseNotes(notes: string): string {
  return DOMPurify.sanitize(marked.parse(notes, { async: false }), {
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
}
