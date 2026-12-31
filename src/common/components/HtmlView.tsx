import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { closeHtmlPreview, htmlPreview } from "../../domain/desktop";
import { useMountedRef } from "../hooks/useMountedRef";
import { useResolvedImages } from "../hooks/useResolvedImages";
import { allowsHtmlPreviewFallback } from "../platform";
import {
  prepareIsolatedHtml,
  prepareServerHtml,
  truncateHtmlPreview,
} from "../lib/htmlPreview";
import "./HtmlView.css";

type ServerMode = "unknown" | "active" | "fallback" | "unavailable";

const fallbackOrUnavailable = (): ServerMode =>
  allowsHtmlPreviewFallback() ? "fallback" : "unavailable";

export function HtmlView({
  source,
  sandbox,
  basePath,
  revision = 0,
  active = true,
  resolveImage,
  label = "Isolated HTML preview",
  className,
}: {
  source: string;
  sandbox?: string;
  basePath?: string;
  revision?: number;
  active?: boolean;
  resolveImage?: (resolvedPath: string) => Promise<string | null>;
  label?: string;
  className?: string;
}) {
  const bounded = useMemo(() => truncateHtmlPreview(source), [source]);
  const boundedSource = bounded.source;
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [serverMode, setServerMode] = useState<ServerMode>(() =>
    sandbox && basePath ? "unknown" : fallbackOrUnavailable(),
  );
  const [retryNonce, setRetryNonce] = useState(0);
  const mountedRef = useMountedRef();
  const activePreviewRef = useRef<string | undefined>(undefined);
  const versionRef = useRef(0);
  const attemptedRef = useRef(false);

  const releasePreview = useCallback((id?: string) => {
    const target = id ?? activePreviewRef.current;
    if (!target) return;
    if (activePreviewRef.current === target) activePreviewRef.current = undefined;
    void closeHtmlPreview(target).catch(() => {});
  }, []);

  useEffect(() => () => releasePreview(), [releasePreview]);

  useEffect(() => {
    attemptedRef.current = false;
    releasePreview();
    setPreviewUrl(null);
    setServerMode(sandbox && basePath ? "unknown" : fallbackOrUnavailable());
  }, [sandbox, basePath, releasePreview]);

  const serverHtml = useMemo(
    () =>
      sandbox && basePath && boundedSource.trim() !== ""
        ? prepareServerHtml(boundedSource, { basePath })
        : "",
    [sandbox, basePath, boundedSource],
  );

  useEffect(() => {
    if (!active || boundedSource.trim() === "") {
      releasePreview();
      setPreviewUrl(null);
      attemptedRef.current = false;
      return;
    }
    if (!sandbox || !basePath) return;
    let cancelled = false;
    const isFirstAttempt = !attemptedRef.current;
    attemptedRef.current = true;
    const failToFallback = () => {
      releasePreview();
      setPreviewUrl(null);
      setServerMode(fallbackOrUnavailable());
    };
    const timer = window.setTimeout(
      () => {
        void htmlPreview(sandbox, basePath, serverHtml)
          .then((handle) => {
            const stale = cancelled || !mountedRef.current;
            if (!handle) {
              if (!stale) failToFallback();
              return;
            }
            if (stale) {
              releasePreview(handle.id);
              return;
            }
            const previous = activePreviewRef.current;
            activePreviewRef.current = handle.id;
            if (previous && previous !== handle.id) releasePreview(previous);
            const sep = handle.url.includes("?") ? "&" : "?";
            setPreviewUrl(`${handle.url}${sep}v=${++versionRef.current}`);
            setServerMode("active");
          })
          .catch(() => {
            if (!cancelled && mountedRef.current) failToFallback();
          });
      },
      isFirstAttempt ? 0 : 150,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, sandbox, basePath, boundedSource, serverHtml, revision, retryNonce, releasePreview, mountedRef]);

  const prepare = useCallback(
    (resolvedImages: ReadonlyMap<string, string | null>) =>
      prepareIsolatedHtml(boundedSource, { basePath, resolvedImages }),
    [boundedSource, basePath],
  );
  const prepared = useResolvedImages(prepare, {
    scopeKey: `${sandbox ?? ""}\0${basePath ?? ""}`,
    basePath,
    enabled: serverMode === "fallback",
    resolveImage,
  });

  const retryPreview = () => {
    attemptedRef.current = false;
    setPreviewUrl(null);
    setServerMode("unknown");
    setRetryNonce((value) => value + 1);
  };

  const classes = ["html-view", className ?? ""].filter(Boolean).join(" ");

  return (
    <div className={classes}>
      <p className="html-view-note">
        Isolated preview.
        {bounded.truncated
          ? " Showing the first 500,000 characters (UTF-16 code units). Switch to Text to inspect the rest."
          : ""}
      </p>
      {source.trim() === "" ? (
        <p className="html-empty">Empty file.</p>
      ) : active && serverMode === "active" && previewUrl ? (
        <iframe
          key={previewUrl}
          className="html-preview-frame"
          title={label}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          allow=""
          src={previewUrl}
        />
      ) : active && serverMode === "fallback" ? (
        <iframe
          className="html-preview-frame"
          title={label}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          allow=""
          srcDoc={prepared.srcDoc}
        />
      ) : serverMode === "unavailable" ? (
        <div className="html-unavailable" role="status">
          <p>Preview unavailable. The isolated preview server could not load this file.</p>
          {sandbox && basePath && (
            <button type="button" className="btn small" onClick={retryPreview}>
              Retry preview
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
