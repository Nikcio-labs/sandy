import { renderMarkdown } from "../../common/lib/markdown";

// GitHub caps release bodies at 125,000 characters; anything larger is truncated before lexing so the webview thread stays bounded.
const MAX_RELEASE_NOTES_LENGTH = 125_000;

export type RenderedReleaseNotes =
  | { kind: "html"; html: string }
  | { kind: "text"; text: string };

export function renderReleaseNotes(notes: string): RenderedReleaseNotes {
  const rendered = renderMarkdown(notes, MAX_RELEASE_NOTES_LENGTH);
  return rendered.kind === "html"
    ? { kind: "html", html: rendered.html }
    : { kind: "text", text: rendered.text };
}
