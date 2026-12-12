import DOMPurify from "dompurify";
import { marked } from "marked";

// Release notes are the GitHub release body from the update manifest, which
// the installer signature does not cover. The dialog only needs the markup
// `marked` emits for README-style notes, so generic HTML sanitizing is too
// permissive: its default allowlist keeps forms, form controls, inline styles
// and images, which are enough to render a credential prompt inside the
// trusted update dialog. Anchors are stripped as well: whoever can replace the
// manifest can replace the notes without touching the signed installer, so an
// actionable URL in this dialog would let them send the user anywhere from
// inside Sandy. Link text remains, but no link survives to be clicked.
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
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
];

const FORBID_TAGS = [
  "style",
  "form",
  "input",
  "button",
  "select",
  "textarea",
  "img",
  "svg",
  "a",
];

export function renderReleaseNotes(notes: string): string {
  return DOMPurify.sanitize(marked.parse(notes, { async: false }), {
    ALLOWED_TAGS,
    ALLOWED_ATTR: [],
    FORBID_TAGS,
    FORBID_ATTR: ["style"],
  });
}
