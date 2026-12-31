import { useEffect, useMemo, useRef, useState } from "react";
import { useMountedRef } from "./useMountedRef";

function baseDirOf(filePath: string): string {
  const index = filePath.lastIndexOf("/");
  return index > 0 ? filePath.slice(0, index) : "";
}

/**
 * Resolves local sandbox image paths into data URLs without cancelling in-flight loads when new paths appear,
 * while discarding stale responses whenever `scopeKey` changes or the component unmounts.
 */
export function useResolvedImages<
  T extends { imagePaths: readonly string[]; imageFallbackPaths?: readonly string[] },
>(
  compute: (images: ReadonlyMap<string, string | null>) => T,
  {
    scopeKey,
    basePath,
    enabled = true,
    resolveImage,
  }: {
    scopeKey: string;
    basePath?: string;
    enabled?: boolean;
    resolveImage?: (resolvedPath: string) => Promise<string | null>;
  },
): T {
  const [images, setImages] = useState<Map<string, string | null>>(() => new Map());
  const mountedRef = useMountedRef();
  const scopeRef = useRef(scopeKey);
  const inFlightRef = useRef(new Map<string, number>());
  const tokenRef = useRef(0);

  useEffect(() => {
    scopeRef.current = scopeKey;
    inFlightRef.current.clear();
    setImages(new Map());
  }, [scopeKey]);

  const result = useMemo(() => compute(images), [compute, images]);

  useEffect(() => {
    if (!enabled || !resolveImage || !result.imagePaths.length) return;
    const baseDir = basePath ? baseDirOf(basePath) : "";
    const fallbacks = result.imageFallbackPaths?.length ? new Set(result.imageFallbackPaths) : null;
    for (const path of result.imagePaths) {
      if (images.has(path) || inFlightRef.current.has(path)) continue;
      const token = ++tokenRef.current;
      inFlightRef.current.set(path, token);
      const load = async (): Promise<string | null> => {
        let dataUrl: string | null = null;
        try {
          dataUrl = await resolveImage(path);
        } catch {
          dataUrl = null;
        }
        if (dataUrl) return dataUrl;
        if (
          fallbacks?.has(path) &&
          baseDir &&
          path.startsWith("/") &&
          !path.startsWith(`${baseDir}/`)
        ) {
          try {
            return await resolveImage(`${baseDir}${path}`);
          } catch {
            return null;
          }
        }
        return null;
      };
      void load().then((resolved) => {
        if (inFlightRef.current.get(path) === token) inFlightRef.current.delete(path);
        if (!mountedRef.current || scopeRef.current !== scopeKey) return;
        setImages((current) => {
          if (current.has(path) && current.get(path) === resolved) return current;
          const next = new Map(current);
          next.set(path, resolved);
          return next;
        });
      });
    }
  }, [
    enabled,
    result.imagePaths,
    result.imageFallbackPaths,
    basePath,
    resolveImage,
    images,
    scopeKey,
    mountedRef,
  ]);

  return result;
}
