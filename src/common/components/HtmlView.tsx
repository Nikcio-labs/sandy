import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { closeHtmlPreview, htmlPreview } from "../../domain/desktop";
import { allowsHtmlPreviewFallback } from "../platform";
import {
  prepareIsolatedHtml,
  prepareServerHtml,
  truncateHtmlPreview,
} from "../lib/htmlPreview";
import "./HtmlView.css";

type ServerMode = "unknown" | "active" | "fallback" | "unavailable";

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
  const [images, setImages] = useState<Map<string, string | null>>(() => new Map());
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [serverMode, setServerMode] = useState<ServerMode>(() =>
    sandbox && basePath ? "unknown" : allowsHtmlPreviewFallback() ? "fallback" : "unavailable",
  );
  const [retryNonce, setRetryNonce] = useState(0);
  const activePreviewRef = useRef<string | undefined>(undefined);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(new Map<string, number>());
  const requestSeqRef = useRef(0);
  const sandboxRef = useRef(sandbox);
  const basePathRef = useRef(basePath);
  const versionRef = useRef(0);
  const attemptedRef = useRef(false);
  const serverGenerationRef = useRef(0);

  const releasePreview = useCallback((id: string) => {
    if (activePreviewRef.current === id) activePreviewRef.current = undefined;
    void closeHtmlPreview(id).catch(() => {});
  }, []);

  const releaseActivePreview = useCallback(() => {
    const id = activePreviewRef.current;
    if (!id) return;
    activePreviewRef.current = undefined;
    void closeHtmlPreview(id).catch(() => {});
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      releaseActivePreview();
    };
  }, [releaseActivePreview]);

  useEffect(() => {
    sandboxRef.current = sandbox;
    basePathRef.current = basePath;
    attemptedRef.current = false;
    inFlightRef.current.clear();
    setImages(new Map());
    releaseActivePreview();
    setPreviewUrl(null);
    setServerMode(
      sandbox && basePath ? "unknown" : allowsHtmlPreviewFallback() ? "fallback" : "unavailable",
    );
  }, [sandbox, basePath, releaseActivePreview]);

  const serverHtml = useMemo(
    () =>
      sandbox && basePath && boundedSource.trim() !== ""
        ? prepareServerHtml(boundedSource, { basePath })
        : "",
    [sandbox, basePath, boundedSource],
  );

  useEffect(() => {
    const generation = ++serverGenerationRef.current;
    if (!active) {
      releaseActivePreview();
      setPreviewUrl(null);
      attemptedRef.current = false;
      return;
    }
    if (!sandbox || !basePath) return;
    if (boundedSource.trim() === "") {
      releaseActivePreview();
      setPreviewUrl(null);
      attemptedRef.current = false;
      return;
    }
    let cancelled = false;
    const isFirstAttempt = !attemptedRef.current;
    attemptedRef.current = true;
    const timer = window.setTimeout(
      () => {
        void htmlPreview(sandbox, basePath, serverHtml)
          .then((handle) => {
            const stale =
              cancelled ||
              !mountedRef.current ||
              serverGenerationRef.current !== generation ||
              sandboxRef.current !== sandbox ||
              basePathRef.current !== basePath;
            if (!handle) {
              if (stale) return;
              releaseActivePreview();
              setPreviewUrl(null);
              setServerMode(allowsHtmlPreviewFallback() ? "fallback" : "unavailable");
              return;
            }
            if (stale) {
              releasePreview(handle.id);
              return;
            }
            const previous = activePreviewRef.current;
            activePreviewRef.current = handle.id;
            if (previous && previous !== handle.id) releasePreview(previous);
            const version = ++versionRef.current;
            const sep = handle.url.includes("?") ? "&" : "?";
            setPreviewUrl(`${handle.url}${sep}v=${version}`);
            setServerMode("active");
          })
          .catch(() => {
            const stale =
              cancelled ||
              !mountedRef.current ||
              serverGenerationRef.current !== generation ||
              sandboxRef.current !== sandbox ||
              basePathRef.current !== basePath;
            if (stale) return;
            releaseActivePreview();
            setPreviewUrl(null);
            setServerMode(allowsHtmlPreviewFallback() ? "fallback" : "unavailable");
          });
      },
      isFirstAttempt ? 0 : 150,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    active,
    sandbox,
    basePath,
    boundedSource,
    serverHtml,
    revision,
    retryNonce,
    releaseActivePreview,
    releasePreview,
  ]);

  const useFallback = serverMode === "fallback";
  const prepared = useMemo(
    () =>
      prepareIsolatedHtml(boundedSource, {
        basePath,
        resolvedImages: images,
      }),
    [boundedSource, basePath, images],
  );

  useEffect(() => {
    if (!useFallback || !resolveImage || !prepared.imagePaths.length) return;
    const currentSandbox = sandbox;
    const currentBase = basePath;
    for (const path of prepared.imagePaths) {
      if (images.has(path) || inFlightRef.current.has(path)) continue;
      const token = ++requestSeqRef.current;
      inFlightRef.current.set(path, token);
      const record = (result: string | null) => {
        if (inFlightRef.current.get(path) === token) inFlightRef.current.delete(path);
        if (
          !mountedRef.current ||
          sandboxRef.current !== currentSandbox ||
          basePathRef.current !== currentBase
        ) {
          return;
        }
        setImages((current) => {
          if (current.get(path) === result && current.has(path)) return current;
          const next = new Map(current);
          next.set(path, result);
          return next;
        });
      };
      void Promise.resolve()
        .then(() => resolveImage(path))
        .then((dataUrl) => record(dataUrl ?? null))
        .catch(() => record(null));
    }
  }, [useFallback, prepared.imagePaths, resolveImage, images, sandbox, basePath]);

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
