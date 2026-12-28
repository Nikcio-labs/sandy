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

export interface TruncatedHtmlSource {
  source: string;
  truncated: boolean;
}

export interface LocalAssetResolution {
  path: string;
  rootRelative: boolean;
}

export function isHtmlPath(path: string): boolean {
  return HTML_EXTENSION.test(path);
}

export function truncateHtmlPreview(
  source: string,
  maxLength = MAX_HTML_PREVIEW_LENGTH,
): TruncatedHtmlSource {
  if (source.length <= maxLength) return { source, truncated: false };
  let end = Math.max(0, maxLength);
  if (end > 0) {
    const last = source.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  }
  return { source: source.slice(0, end), truncated: true };
}

function isLocalAssetPath(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("#")) return false;
  if (SCHEME_PREFIX.test(trimmed)) return false;
  return true;
}

function splitUrlSuffix(raw: string): { path: string; suffix: string } {
  const index = raw.search(/[?#]/);
  return index < 0
    ? { path: raw, suffix: "" }
    : { path: raw.slice(0, index), suffix: raw.slice(index) };
}

function baseDirectoryOf(filePath: string): string {
  const slash = filePath.lastIndexOf("/");
  if (slash < 0) return "/";
  return slash === 0 ? "/" : filePath.slice(0, slash);
}

function decodeAssetSegment(segment: string): string | null {
  // The native preview server decodes the request path wholesale, so an encoded slash or
  // backslash would silently become a new path separator (for example `%2Fetc` -> `/etc`).
  if (/%2f|%5c/i.test(segment)) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    return null;
  }
  if (decoded.includes("/") || decoded.includes("\\") || decoded.includes("\0")) return null;
  return decoded;
}

/**
 * Resolve a local HTML asset URL against the file's directory. Root-relative URLs are treated
 * as relative to that directory rather than the sandbox root, matching browser fallback
 * semantics and keeping every candidate confined to the HTML file's directory tree.
 */
export function resolveLocalAssetPath(
  basePath: string,
  rawUrl: string,
): LocalAssetResolution | null {
  const trimmed = rawUrl.trim();
  if (!basePath || !isLocalAssetPath(trimmed)) return null;
  if (trimmed.includes("\\") || trimmed.includes("\0")) return null;
  const { path: rawPath } = splitUrlSuffix(trimmed);
  if (!rawPath || rawPath.includes("\\") || rawPath.includes("\0")) return null;
  const rootRelative = rawPath.startsWith("/");
  const baseDirectory = baseDirectoryOf(basePath);
  const stack = baseDirectory === "/" ? [] : baseDirectory.split("/").filter(Boolean);
  const baseDepth = stack.length;
  const segments = rawPath.split("/");
  if (rootRelative) segments.shift();
  for (const segment of segments) {
    if (!segment) continue;
    const decoded = decodeAssetSegment(segment);
    if (decoded === null) return null;
    if (!decoded || decoded === ".") continue;
    if (decoded === "..") {
      if (stack.length <= baseDepth) return null;
      stack.pop();
      continue;
    }
    if (decoded.startsWith(".")) return null;
    stack.push(decoded);
  }
  return { path: `/${stack.join("/")}`, rootRelative };
}

function resolveLocalAsset(
  rawUrl: string,
  basePath: string | undefined,
  resolvedImages: ReadonlyMap<string, string | null> | undefined,
  imagePaths: Set<string>,
): string | null {
  if (!basePath) return null;
  const resolved = resolveLocalAssetPath(basePath, rawUrl);
  if (!resolved) return null;
  imagePaths.add(resolved.path);
  const dataUrl = resolvedImages?.get(resolved.path);
  return dataUrl && SAFE_DATA_IMAGE_URL.test(dataUrl) ? dataUrl : null;
}

function isCssWhitespace(ch: string | undefined): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";
}

function isCssNameCharacter(ch: string | undefined): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x5a) ||
    (code >= 0x61 && code <= 0x7a) ||
    ch === "_" ||
    ch === "-" ||
    code >= 0x80
  );
}

function skipCssComment(css: string, start: number): number {
  const end = css.indexOf("*/", start + 2);
  return end < 0 ? css.length : end + 2;
}

function skipCssEscape(css: string, start: number): number {
  let index = start + 1;
  if (index >= css.length) return index;
  const hex = /^[0-9a-fA-F]{1,6}/.exec(css.slice(index, index + 6));
  if (hex) {
    index += hex[0].length;
    if (index < css.length && isCssWhitespace(css[index])) {
      if (css[index] === "\r" && css[index + 1] === "\n") index += 2;
      else index += 1;
    }
    return index;
  }
  if (css[index] === "\r" && css[index + 1] === "\n") return index + 2;
  return index + 1;
}

function skipCssString(css: string, start: number): number {
  const quote = css[start];
  let index = start + 1;
  while (index < css.length) {
    const ch = css[index];
    if (ch === "\\") {
      index = skipCssEscape(css, index);
      continue;
    }
    if (ch === quote) return index + 1;
    if (ch === "\n" || ch === "\r" || ch === "\f") return index;
    index += 1;
  }
  return index;
}

function decodeCssEscapes(input: string): string {
  let output = "";
  for (let index = 0; index < input.length; index += 1) {
    const ch = input[index];
    if (ch !== "\\") {
      output += ch;
      continue;
    }
    index += 1;
    if (index >= input.length) break;
    const hex = /^[0-9a-fA-F]{1,6}/.exec(input.slice(index, index + 6));
    if (hex) {
      const codePoint = Number.parseInt(hex[0], 16);
      output +=
        codePoint === 0 ||
        codePoint > 0x10ffff ||
        (codePoint >= 0xd800 && codePoint <= 0xdfff)
          ? "\uFFFD"
          : String.fromCodePoint(codePoint);
      index += hex[0].length - 1;
      if (index + 1 < input.length && isCssWhitespace(input[index + 1])) {
        if (input[index + 1] === "\r" && input[index + 2] === "\n") index += 2;
        else index += 1;
      }
      continue;
    }
    if (input[index] === "\r" && input[index + 1] === "\n") {
      index += 1;
    } else if (input[index] !== "\n" && input[index] !== "\r" && input[index] !== "\f") {
      output += input[index];
    }
  }
  return output;
}

function skipCssTrivia(css: string, start: number): number {
  let index = start;
  while (index < css.length) {
    if (isCssWhitespace(css[index])) {
      index += 1;
      continue;
    }
    if (css[index] === "/" && css[index + 1] === "*") {
      index = skipCssComment(css, index);
      continue;
    }
    break;
  }
  return index;
}

function readCssString(css: string, start: number): { end: number; value: string } | null {
  const quote = css[start];
  let index = start + 1;
  let raw = "";
  while (index < css.length) {
    const ch = css[index];
    if (ch === "\\") {
      const escapeEnd = skipCssEscape(css, index);
      raw += css.slice(index, escapeEnd);
      index = escapeEnd;
      continue;
    }
    if (ch === quote) return { end: index + 1, value: decodeCssEscapes(raw) };
    if (ch === "\n" || ch === "\r" || ch === "\f") return null;
    raw += ch;
    index += 1;
  }
  return null;
}

function parseCssUrlToken(css: string, start: number): { end: number; url: string } | null {
  let index = skipCssTrivia(css, start + 4);
  if (index >= css.length) return null;
  const quote = css[index];
  if (quote === '"' || quote === "'") {
    const string = readCssString(css, index);
    if (!string) return null;
    index = skipCssTrivia(css, string.end);
    if (css[index] !== ")") return null;
    return { end: index + 1, url: string.value };
  }
  const contentStart = index;
  let depth = 1;
  let contentEnd = -1;
  let rawEnd = -1;
  while (index < css.length) {
    const ch = css[index];
    if (ch === "\\") {
      index = skipCssEscape(css, index);
      continue;
    }
    if (ch === "(") {
      depth += 1;
      index += 1;
      continue;
    }
    if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        contentEnd = index;
        rawEnd = index;
        break;
      }
      index += 1;
      continue;
    }
    if (isCssWhitespace(ch)) {
      const afterWhitespace = skipCssTrivia(css, index);
      if (depth === 1 && css[afterWhitespace] === ")") {
        contentEnd = afterWhitespace;
        rawEnd = index;
        break;
      }
      return null;
    }
    index += 1;
  }
  if (contentEnd < 0 || rawEnd < 0) return null;
  return {
    end: contentEnd + 1,
    url: decodeCssEscapes(css.slice(contentStart, rawEnd)),
  };
}

function formatCssUrl(value: string): string {
  const escaped = value
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("<", "\\3c ")
    .replaceAll(">", "\\3e ")
    .replace(/[\n\r\f]/g, (ch) => `\\${ch.charCodeAt(0).toString(16)} `);
  return `url("${escaped}")`;
}

/** Scan CSS and replace only real `url(...)` tokens, leaving strings, comments, and other text untouched. */
export function rewriteCssUrls(
  css: string,
  rewriteUrl: (rawUrl: string) => string | null,
): string {
  let output = "";
  let last = 0;
  let index = 0;
  while (index < css.length) {
    const ch = css[index];
    if (ch === "\\") {
      index = skipCssEscape(css, index);
      continue;
    }
    if (ch === "/" && css[index + 1] === "*") {
      index = skipCssComment(css, index);
      continue;
    }
    if (ch === '"' || ch === "'") {
      index = skipCssString(css, index);
      continue;
    }
    const isUrlFunction =
      (ch === "u" || ch === "U") &&
      css.slice(index, index + 3).toLowerCase() === "url" &&
      css[index + 3] === "(" &&
      !isCssNameCharacter(css[index - 1]);
    if (isUrlFunction) {
      const token = parseCssUrlToken(css, index);
      if (token) {
        const replacement = rewriteUrl(token.url);
        if (replacement !== null) {
          output += css.slice(last, index) + formatCssUrl(replacement);
          last = token.end;
        }
        index = token.end;
        continue;
      }
    }
    index += 1;
  }
  return last === 0 ? css : output + css.slice(last);
}

function isSrcsetWhitespace(ch: string | undefined): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";
}

/**
 * Parse srcset candidates without splitting on commas inside URLs (data URLs and filenames can
 * contain commas). URLs run until whitespace; a trailing comma terminates a descriptor-less
 * candidate.
 */
export function rewriteSrcset(
  srcset: string,
  rewriteUrl: (rawUrl: string) => string | null,
): string {
  const candidates: string[] = [];
  let changed = false;
  let index = 0;
  while (index < srcset.length) {
    while (
      index < srcset.length &&
      (isSrcsetWhitespace(srcset[index]) || srcset[index] === ",")
    ) {
      index += 1;
    }
    if (index >= srcset.length) break;
    const urlStart = index;
    while (index < srcset.length && !isSrcsetWhitespace(srcset[index])) index += 1;
    let url = srcset.slice(urlStart, index);
    let descriptor = "";
    if (url.endsWith(",")) {
      url = url.replace(/,+$/, "");
    } else {
      while (index < srcset.length && isSrcsetWhitespace(srcset[index])) index += 1;
      const descriptorStart = index;
      let depth = 0;
      while (index < srcset.length) {
        const ch = srcset[index];
        if (ch === "(") depth += 1;
        else if (ch === ")" && depth > 0) depth -= 1;
        else if (ch === "," && depth === 0) break;
        index += 1;
      }
      descriptor = srcset.slice(descriptorStart, index).trim();
      if (srcset[index] === ",") index += 1;
    }
    if (!url) continue;
    const replacement = rewriteUrl(url);
    if (replacement !== null) {
      changed = true;
      url = replacement;
    }
    candidates.push(descriptor ? `${url} ${descriptor}` : url);
  }
  return changed ? candidates.join(", ") : srcset;
}

function stripPreviewOverrides(doc: Document) {
  for (const base of doc.querySelectorAll("base")) {
    base.remove();
  }
  for (const meta of doc.querySelectorAll("meta[http-equiv]")) {
    const equiv = meta.getAttribute("http-equiv")?.trim().toLowerCase();
    if (equiv === "refresh" || equiv === "content-security-policy") {
      meta.remove();
    }
  }
}

export function prepareIsolatedHtml(
  source: string,
  options?: {
    basePath?: string;
    resolvedImages?: ReadonlyMap<string, string | null>;
  },
): PreparedHtmlDocument {
  const { source: bounded, truncated } = truncateHtmlPreview(source);
  const doc = new DOMParser().parseFromString(bounded, "text/html");
  const head = doc.head;
  const imagePaths = new Set<string>();
  stripPreviewOverrides(doc);

  const rewriteImage = (rawUrl: string) => {
    if (!isLocalAssetPath(rawUrl)) return null;
    return resolveLocalAsset(rawUrl, options?.basePath, options?.resolvedImages, imagePaths);
  };

  for (const img of doc.querySelectorAll("img")) {
    const rawSrc = img.getAttribute("src")?.trim() ?? "";
    if (rawSrc && isLocalAssetPath(rawSrc)) {
      const dataUrl = resolveLocalAsset(
        rawSrc,
        options?.basePath,
        options?.resolvedImages,
        imagePaths,
      );
      if (dataUrl) img.setAttribute("src", dataUrl);
    }
    const rawSrcset = img.getAttribute("srcset");
    if (rawSrcset) {
      img.setAttribute("srcset", rewriteSrcset(rawSrcset, rewriteImage));
    }
  }

  for (const sourceEl of doc.querySelectorAll("picture source[srcset]")) {
    const rawSrcset = sourceEl.getAttribute("srcset");
    if (rawSrcset) {
      sourceEl.setAttribute("srcset", rewriteSrcset(rawSrcset, rewriteImage));
    }
  }

  for (const styleEl of doc.querySelectorAll("style")) {
    const rawCss = styleEl.textContent ?? "";
    const rewritten = rewriteCssUrls(rawCss, rewriteImage);
    if (rewritten !== rawCss) styleEl.textContent = rewritten;
  }

  for (const element of doc.querySelectorAll("[style]")) {
    const rawStyle = element.getAttribute("style") ?? "";
    const rewritten = rewriteCssUrls(rawStyle, rewriteImage);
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

function rewriteRootRelativeUrl(rawUrl: string, basePath: string | undefined): string | null {
  const trimmed = rawUrl.trim();
  if (!basePath || !trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  const { suffix } = splitUrlSuffix(trimmed);
  const resolved = resolveLocalAssetPath(basePath, trimmed);
  if (!resolved || !resolved.rootRelative) return null;
  const baseDirectory = baseDirectoryOf(basePath);
  const baseSegments = baseDirectory === "/" ? [] : baseDirectory.split("/").filter(Boolean);
  const resolvedSegments = resolved.path.split("/").filter(Boolean);
  if (resolvedSegments.length < baseSegments.length) return null;
  for (let index = 0; index < baseSegments.length; index += 1) {
    if (resolvedSegments[index] !== baseSegments[index]) return null;
  }
  const relativeSegments = resolvedSegments.slice(baseSegments.length);
  if (!relativeSegments.length) return null;
  return `${relativeSegments.map(encodeURIComponent).join("/")}${suffix}`;
}

/**
 * Prepare HTML for the native loopback preview server. Unlike the srcDoc fallback, this keeps
 * scripts, styles, and external HTTPS assets intact, but strips document-level overrides and
 * rewrites root-relative local URLs so they resolve beneath the preview token path.
 */
export function prepareServerHtml(source: string, options?: { basePath?: string }): string {
  const doc = new DOMParser().parseFromString(source, "text/html");
  stripPreviewOverrides(doc);
  const rewriteUrl = (rawUrl: string) => rewriteRootRelativeUrl(rawUrl, options?.basePath);

  for (const element of doc.querySelectorAll("[src], [href], [poster], [xlink\\:href]")) {
    for (const attribute of ["src", "href", "poster", "xlink:href"]) {
      const raw = element.getAttribute(attribute);
      if (raw === null) continue;
      const rewritten = rewriteUrl(raw);
      if (rewritten !== null) element.setAttribute(attribute, rewritten);
    }
  }

  for (const element of doc.querySelectorAll("[srcset], [imagesrcset]")) {
    for (const attribute of ["srcset", "imagesrcset"]) {
      const raw = element.getAttribute(attribute);
      if (raw === null) continue;
      const rewritten = rewriteSrcset(raw, rewriteUrl);
      if (rewritten !== raw) element.setAttribute(attribute, rewritten);
    }
  }

  for (const styleEl of doc.querySelectorAll("style")) {
    const rawCss = styleEl.textContent ?? "";
    const rewritten = rewriteCssUrls(rawCss, rewriteUrl);
    if (rewritten !== rawCss) styleEl.textContent = rewritten;
  }

  for (const element of doc.querySelectorAll("[style]")) {
    const rawStyle = element.getAttribute("style") ?? "";
    const rewritten = rewriteCssUrls(rawStyle, rewriteUrl);
    if (rewritten !== rawStyle) element.setAttribute("style", rewritten);
  }

  return `<!doctype html>${doc.documentElement.outerHTML}`;
}
