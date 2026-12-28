import { useEffect, useMemo, useState } from "react";
import { prepareIsolatedHtml } from "../lib/htmlPreview";
import "./HtmlView.css";

function readStyleNonce(): string | undefined {
  if (typeof document === "undefined") return undefined;
  return document.querySelector<HTMLMetaElement>('meta[name="terminal-style"]')?.nonce;
}

export function HtmlView({
  source,
  basePath,
  resolveImage,
  label = "Isolated HTML preview",
  className,
}: {
  source: string;
  basePath?: string;
  resolveImage?: (resolvedPath: string) => Promise<string | null>;
  label?: string;
  className?: string;
}) {
  const [images, setImages] = useState<Map<string, string | null>>(() => new Map());
  const styleNonce = readStyleNonce();

  const prepared = useMemo(
    () => prepareIsolatedHtml(source, { basePath, resolvedImages: images, styleNonce }),
    [source, basePath, images, styleNonce],
  );

  useEffect(() => {
    if (!resolveImage || !prepared.imagePaths.length) return;
    const missing = prepared.imagePaths.filter((path) => !images.has(path));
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
  }, [prepared.imagePaths, resolveImage, images]);

  const classes = ["html-view", className ?? ""].filter(Boolean).join(" ");

  return (
    <div className={classes}>
      <p className="html-view-note">
        Isolated preview · Scripts and external requests are blocked.
        {prepared.truncated
          ? " Showing the first 500,000 characters. Switch to Text to inspect the rest."
          : ""}
      </p>
      {source.trim() === "" ? (
        <p className="html-empty">Empty file.</p>
      ) : (
        <iframe
          className="html-preview-frame"
          title={label}
          sandbox=""
          referrerPolicy="no-referrer"
          srcDoc={prepared.srcDoc}
        />
      )}
    </div>
  );
}
