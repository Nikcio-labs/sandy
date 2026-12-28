import { resolveSandboxPath } from "./markdown";

export const MAX_HTML_PREVIEW_LENGTH = 500_000;

const HTML_EXTENSION = /\.(?:html|htm)$/i;
const SAFE_DATA_IMAGE_URL =
  /^data:image\/(?:png|jpeg|jpg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon|svg\+xml)(?:[;,])/i;
const SCHEME_PREFIX = /^[a-zA-Z][a-zA-Z\d+.-]*:/;

const PREVIEW_CSP = [
  "default-src https: data: blob:",
  "script-src 'unsafe-inline' 'unsafe-eval' https: data: blob:",
  "style-src 'unsafe-inline' https: data: blob:",
  "img-src https: data: blob:",
  "font-src https: data: blob:",
  "media-src https: data: blob:",
  "connect-src https:",
  "frame-src https:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

export interface PreparedHtmlDocument {
  srcDoc: string;
  truncated: boolean;
  imagePaths: string[];
}

export function isHtmlPath(path: string): boolean {
  return HTML_EXTENSION.test(path);
}

function isLocalAssetPath(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("#")) return false;
  if (SCHEME_PREFIX.test(trimmed)) return false;
  return true;
}

function resolveLocalAsset(
  rawUrl: string,
  basePath: string | undefined,
  resolvedImages: ReadonlyMap<string, string | null> | undefined,
  imagePaths: Set<string>,
): string | null {
  if (!basePath || !isLocalAssetPath(rawUrl)) return null;
  const resolved = resolveSandboxPath(basePath, rawUrl);
  imagePaths.add(resolved);
  const dataUrl = resolvedImages?.get(resolved);
  return dataUrl && SAFE_DATA_IMAGE_URL.test(dataUrl) ? dataUrl : null;
}

function rewriteCssUrls(
  css: string,
  basePath: string | undefined,
  resolvedImages: ReadonlyMap<string, string | null> | undefined,
  imagePaths: Set<string>,
): string {
  return css.replace(/url\s*\(([^)]*)\)/gi, (match, rawInner: string) => {
    const trimmed = rawInner.trim();
    let unquoted = trimmed;
    if (
      (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
      unquoted = trimmed.slice(1, -1).trim();
    }
    if (!isLocalAssetPath(unquoted)) return match;
    const dataUrl = resolveLocalAsset(unquoted, basePath, resolvedImages, imagePaths);
    return dataUrl ? `url("${dataUrl}")` : match;
  });
}

function rewriteSrcset(
  srcset: string,
  basePath: string | undefined,
  resolvedImages: ReadonlyMap<string, string | null> | undefined,
  imagePaths: Set<string>,
): string {
  return srcset
    .split(",")
    .map((candidate) => {
      const trimmed = candidate.trim();
      if (!trimmed) return "";
      const parts = trimmed.split(/\s+/);
      const url = parts[0];
      if (!url || !isLocalAssetPath(url)) return trimmed;
      const dataUrl = resolveLocalAsset(url, basePath, resolvedImages, imagePaths);
      if (!dataUrl) return trimmed;
      return [dataUrl, ...parts.slice(1)].join(" ");
    })
    .filter(Boolean)
    .join(", ");
}

export function prepareIsolatedHtml(
  source: string,
  options?: {
    basePath?: string;
    resolvedImages?: ReadonlyMap<string, string | null>;
  },
): PreparedHtmlDocument {
  const truncated = source.length > MAX_HTML_PREVIEW_LENGTH;
  const slice = truncated ? source.slice(0, MAX_HTML_PREVIEW_LENGTH) : source;
  const doc = new DOMParser().parseFromString(slice, "text/html");
  const head = doc.head;
  const imagePaths = new Set<string>();

  for (const base of doc.querySelectorAll("base")) {
    base.remove();
  }
  for (const meta of doc.querySelectorAll("meta[http-equiv]")) {
    const equiv = meta.getAttribute("http-equiv")?.trim().toLowerCase();
    if (equiv === "refresh" || equiv === "content-security-policy") {
      meta.remove();
    }
  }

  for (const img of doc.querySelectorAll("img")) {
    const rawSrc = img.getAttribute("src")?.trim() ?? "";
    if (rawSrc && isLocalAssetPath(rawSrc)) {
      const dataUrl = resolveLocalAsset(rawSrc, options?.basePath, options?.resolvedImages, imagePaths);
      if (dataUrl) img.setAttribute("src", dataUrl);
    }
    const rawSrcset = img.getAttribute("srcset");
    if (rawSrcset) {
      img.setAttribute(
        "srcset",
        rewriteSrcset(rawSrcset, options?.basePath, options?.resolvedImages, imagePaths),
      );
    }
  }

  for (const sourceEl of doc.querySelectorAll("picture source[srcset]")) {
    const rawSrcset = sourceEl.getAttribute("srcset");
    if (rawSrcset) {
      sourceEl.setAttribute(
        "srcset",
        rewriteSrcset(rawSrcset, options?.basePath, options?.resolvedImages, imagePaths),
      );
    }
  }

  for (const styleEl of doc.querySelectorAll("style")) {
    const rawCss = styleEl.textContent ?? "";
    const rewritten = rewriteCssUrls(rawCss, options?.basePath, options?.resolvedImages, imagePaths);
    if (rewritten !== rawCss) styleEl.textContent = rewritten;
  }

  for (const element of doc.querySelectorAll("[style]")) {
    const rawStyle = element.getAttribute("style") ?? "";
    const rewritten = rewriteCssUrls(
      rawStyle,
      options?.basePath,
      options?.resolvedImages,
      imagePaths,
    );
    if (rewritten !== rawStyle) element.setAttribute("style", rewritten);
  }

  const cspMeta = doc.createElement("meta");
  cspMeta.setAttribute("http-equiv", "Content-Security-Policy");
  cspMeta.setAttribute("content", PREVIEW_CSP);
  head.insertBefore(cspMeta, head.firstChild);

  return {
    srcDoc: `<!doctype html>${doc.documentElement.outerHTML}`,
    truncated,
    imagePaths: [...imagePaths],
  };
}
