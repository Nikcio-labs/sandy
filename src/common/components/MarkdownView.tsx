import { useMemo } from "react";
import { handleMarkdownLinkClick, renderMarkdown } from "../lib/markdown";
import "./MarkdownView.css";

export function MarkdownView({
  source,
  label = "Rendered markdown",
}: {
  source: string;
  label?: string;
}) {
  const rendered = useMemo(() => renderMarkdown(source), [source]);

  return (
    <div className="markdown-view" tabIndex={0} role="region" aria-label={label}>
      {rendered.truncated && (
        <p className="markdown-truncated-note">
          Showing the first 250,000 characters in Markdown preview. Switch to Text to inspect the
          rest.
        </p>
      )}
      {source.trim() === "" ? (
        <p className="markdown-empty">Empty file.</p>
      ) : rendered.kind === "html" ? (
        <div
          className="markdown-body"
          onClick={handleMarkdownLinkClick}
          dangerouslySetInnerHTML={{ __html: rendered.html }}
        />
      ) : (
        <div className="markdown-body markdown-body-plain">{rendered.text}</div>
      )}
    </div>
  );
}
