import { useEffect, useMemo, useRef, useState } from "react";
import {
  handleMarkdownLinkClick,
  parseMarkdownDocument,
  slugifyHeading,
} from "../lib/markdown";
import { MermaidBlock } from "./MermaidBlock";
import "./MarkdownView.css";

export function MarkdownView({
  source,
  basePath,
  resolveImage,
  onOpenFile,
  anchor,
  anchorNonce,
  label = "Rendered markdown",
  className,
}: {
  source: string;
  basePath?: string;
  resolveImage?: (resolvedPath: string) => Promise<string | null>;
  onOpenFile?: (resolvedPath: string, anchor?: string) => void;
  anchor?: string;
  anchorNonce?: number;
  label?: string;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [images, setImages] = useState<Map<string, string | null>>(() => new Map());

  const parsed = useMemo(
    () => parseMarkdownDocument(source, { basePath, resolvedImages: images }),
    [source, basePath, images],
  );

  useEffect(() => {
    if (!resolveImage || !parsed.imagePaths.length) return;
    const missing = parsed.imagePaths.filter((path) => !images.has(path));
    if (!missing.length) return;
    let active = true;
    for (const path of missing) {
      void resolveImage(path)
        .then((dataUrl) => {
          if (!active) return;
          setImages((current) => {
            if (current.has(path)) return current;
            const next = new Map(current);
            next.set(path, dataUrl);
            return next;
          });
        })
        .catch(() => {
          if (!active) return;
          setImages((current) => {
            if (current.has(path)) return current;
            const next = new Map(current);
            next.set(path, null);
            return next;
          });
        });
    }
    return () => {
      active = false;
    };
  }, [parsed.imagePaths, resolveImage, images]);

  useEffect(() => {
    if (!anchor || !container.current) return;
    const targetId = `md-h-${slugifyHeading(anchor)}`;
    const heading = [...container.current.querySelectorAll<HTMLElement>("[id]")].find(
      (node) => node.id === targetId || node.id.startsWith(`${targetId}-`),
    );
    if (heading) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      heading.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    }
  }, [anchor, anchorNonce, source, parsed.segments]);

  const classes = className ? `markdown-view ${className}` : "markdown-view";

  return (
    <div ref={container} className={classes} tabIndex={0} role="region" aria-label={label}>
      {parsed.truncated && (
        <p className="markdown-truncated-note">
          Showing the first 250,000 characters in Markdown preview. Switch to Text to inspect the
          rest.
        </p>
      )}
      {source.trim() === "" ? (
        <p className="markdown-empty">Empty file.</p>
      ) : parsed.fallbackText !== undefined ? (
        <div className="markdown-body markdown-body-plain">{parsed.fallbackText}</div>
      ) : (
        <div
          className="markdown-body"
          onClick={(event) =>
            handleMarkdownLinkClick(event, {
              container: container.current,
              basePath,
              onOpenFile,
            })
          }
        >
          {parsed.segments.map((segment, index) =>
            segment.kind === "mermaid" ? (
              <MermaidBlock key={`m-${index}`} code={segment.code} />
            ) : (
              <div key={`h-${index}`} dangerouslySetInnerHTML={{ __html: segment.html }} />
            ),
          )}
        </div>
      )}
    </div>
  );
}
