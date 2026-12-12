import DOMPurify from "dompurify";
import { marked } from "marked";
import { displayText } from "../../common/lib/displayText";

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

/**
 * Markdown becomes HTML and the browser decodes character references when the
 * sanitized string is assigned to the dialog, so escaping the notes before
 * `marked` misses `&#x202E;`, `&#8238;` and `&rlm;`. Replace bidi controls in
 * the sanitized tree's text nodes instead, after every reference has decoded.
 */
function escapeBidiInHtml(html: string): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);
  for (const node of textNodes) {
    const value = node.data;
    const escaped = displayText(value);
    if (escaped !== value) node.data = escaped;
  }
  return template.innerHTML;
}

export function renderReleaseNotes(notes: string): string {
  const sanitized = DOMPurify.sanitize(marked.parse(notes, { async: false }), {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ["href"],
    FORBID_TAGS,
    FORBID_ATTR: ["style"],
  });
  return escapeBidiInHtml(sanitized);
}
