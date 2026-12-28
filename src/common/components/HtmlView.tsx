import { useEffect, useMemo, useRef, useState } from "react";
import { closeHtmlPreview, htmlPreview } from "../../domain/desktop";
import { prepareIsolatedHtml } from "../lib/htmlPreview";
import "./HtmlView.css";

function baseDirOf(filePath: string): string {
  const index = filePath.lastIndexOf("/");
  return index > 0 ? filePath.slice(0, index) : "";
}

export function HtmlView({
  source,
  sandbox,
  basePath,
  revision = 0,
  resolveImage,
  label = "Isolated HTML preview",
  className,
}: {
  source: string;
  sandbox?: string;
  basePath?: string;
  revision?: number;
  resolveImage?: (resolvedPath: string) => Promise<string | null>;
  label?: string;
  className?: string;
}) {
  const [images, setImages] = useState<Map<string, string | null>>(() => new Map());
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [serverMode, setServerMode] = useState<"unknown" | "active" | "fallback">(
    sandbox && basePath ? "unknown" : "fallback",
  );
  const previewIdRef = useRef<string | undefined>(undefined);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(new Set<string>());
  const basePathRef = useRef(basePath);
  const versionRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const id = previewIdRef.current;
      previewIdRef.current = undefined;
      if (id) void closeHtmlPreview(id).catch(() => {});
    };
  }, []);

  useEffect(() => {
    basePathRef.current = basePath;
    inFlightRef.current.clear();
    setImages(new Map());
    const id = previewIdRef.current;
    previewIdRef.current = undefined;
    if (id) void closeHtmlPreview(id).catch(() => {});
    setPreviewUrl(null);
    setServerMode(sandbox && basePath ? "unknown" : "fallback");
  }, [sandbox, basePath]);

  useEffect(() => {
    if (!sandbox || !basePath) return;
    if (source.trim() === "") {
      setPreviewUrl(null);
      setServerMode("fallback");
      return;
    }
    let cancelled = false;
    const isInitial = !previewIdRef.current;
    const timer = window.setTimeout(
      () => {
        void htmlPreview(sandbox, basePath, source, previewIdRef.current)
          .then((handle) => {
            if (cancelled || !mountedRef.current) {
              if (handle && handle.id !== previewIdRef.current) {
                void closeHtmlPreview(handle.id).catch(() => {});
              }
              return;
            }
            if (!handle) {
              setPreviewUrl(null);
              setServerMode("fallback");
              return;
            }
            previewIdRef.current = handle.id;
            const version = ++versionRef.current;
            const sep = handle.url.includes("?") ? "&" : "?";
            setPreviewUrl(`${handle.url}${sep}v=${version}`);
            setServerMode("active");
          })
          .catch(() => {
            if (cancelled || !mountedRef.current) return;
            setPreviewUrl(null);
            setServerMode("fallback");
          });
      },
      isInitial ? 0 : 150,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sandbox, basePath, source, revision]);

  const useFallback = serverMode === "fallback";
  const prepared = useMemo(
    () =>
      prepareIsolatedHtml(source, {
        basePath,
        resolvedImages: images,
      }),
    [source, basePath, images],
  );

  useEffect(() => {
    if (!useFallback || !resolveImage || !prepared.imagePaths.length) return;
    const currentBase = basePath;
    const baseDir = currentBase ? baseDirOf(currentBase) : "";
    for (const path of prepared.imagePaths) {
      if (images.has(path) || inFlightRef.current.has(path)) continue;
      inFlightRef.current.add(path);
      const record = (result: string | null) => {
        inFlightRef.current.delete(path);
        if (!mountedRef.current || basePathRef.current !== currentBase) return;
        setImages((current) => {
          if (current.get(path) === result && current.has(path)) return current;
          const next = new Map(current);
          next.set(path, result);
          return next;
        });
      };
      void resolveImage(path)
        .then(async (dataUrl) => {
          if (dataUrl) return record(dataUrl);
          if (baseDir && path.startsWith("/") && !path.startsWith(`${baseDir}/`)) {
            const fallback = await resolveImage(`${baseDir}${path}`).catch(() => null);
            return record(fallback);
          }
          record(null);
        })
        .catch(async () => {
          if (baseDir && path.startsWith("/") && !path.startsWith(`${baseDir}/`)) {
            const fallback = await resolveImage(`${baseDir}${path}`).catch(() => null);
            return record(fallback);
          }
          record(null);
        });
    }
  }, [useFallback, prepared.imagePaths, resolveImage, images, basePath]);

  const classes = ["html-view", className ?? ""].filter(Boolean).join(" ");

  return (
    <div className={classes}>
      <p className="html-view-note">
        Isolated preview · Sandboxed from Sandy and host services.
        {prepared.truncated
          ? " Showing the first 500,000 characters. Switch to Text to inspect the rest."
          : ""}
      </p>
      {source.trim() === "" ? (
        <p className="html-empty">Empty file.</p>
      ) : serverMode === "active" && previewUrl ? (
        <iframe
          key={previewUrl}
          className="html-preview-frame"
          title={label}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          allow=""
          src={previewUrl}
        />
      ) : serverMode === "fallback" ? (
        <iframe
          className="html-preview-frame"
          title={label}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          allow=""
          srcDoc={prepared.srcDoc}
        />
      ) : null}
    </div>
  );
}
