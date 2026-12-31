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

export const isHtmlPath = (path: string) => HTML_EXTENSION.test(path);

export function truncateHtmlPreview(source: string, maxLength = MAX_HTML_PREVIEW_LENGTH): TruncatedHtmlSource {
  if (source.length <= maxLength) return { source, truncated: false };
  let end = Math.max(0, maxLength);
  if (end > 0 && source.charCodeAt(end - 1) >= 0xd800 && source.charCodeAt(end - 1) <= 0xdbff) end -= 1;
  return { source: source.slice(0, end), truncated: true };
}

const isLocalAssetPath = (raw: string) => {
  const t = raw.trim();
  return Boolean(t) && !t.startsWith("//") && !t.startsWith("#") && !SCHEME_PREFIX.test(t);
};

const splitUrlSuffix = (raw: string) => {
  const idx = raw.search(/[?#]/);
  return idx < 0 ? { path: raw, suffix: "" } : { path: raw.slice(0, idx), suffix: raw.slice(idx) };
};

const baseDirectoryOf = (filePath: string) => {
  const slash = filePath.lastIndexOf("/");
  return slash <= 0 ? "/" : filePath.slice(0, slash);
};

/** Resolve a local asset URL confined to the HTML file's directory tree, rejecting traversal, dotfiles, and encoded separators. */
export function resolveLocalAssetPath(basePath: string, rawUrl: string): LocalAssetResolution | null {
  const trimmed = rawUrl.trim();
  if (!basePath || !isLocalAssetPath(trimmed) || trimmed.includes("\\") || trimmed.includes("\0")) return null;
  const { path: rawPath } = splitUrlSuffix(trimmed);
  if (!rawPath || rawPath.includes("\\") || rawPath.includes("\0")) return null;
  const rootRelative = rawPath.startsWith("/");
  const baseDir = baseDirectoryOf(basePath);
  const stack = baseDir === "/" ? [] : baseDir.split("/").filter(Boolean);
  const baseDepth = stack.length;
  const segments = rawPath.split("/");
  if (rootRelative) segments.shift();
  for (const segment of segments) {
    if (!segment) continue;
    // The native preview server decodes paths wholesale, so encoded separators must be rejected before decoding.
    if (/%2f|%5c/i.test(segment)) return null;
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (!decoded || decoded === ".") continue;
    if (decoded.includes("/") || decoded.includes("\\") || decoded.includes("\0")) return null;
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

const isCssSpace = (ch?: string) => ch !== undefined && " \t\n\r\f".includes(ch);
const isCssIdent = (ch?: string) =>
  ch !== undefined && (/[A-Za-z0-9_-]/.test(ch) || ch.charCodeAt(0) >= 0x80);

function decodeCssEscapes(input: string): string {
  if (!input.includes("\\")) return input;
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    if (input[i] !== "\\") {
      out += input[i];
      continue;
    }
    if (++i >= input.length) break;
    const hex = /^[0-9a-fA-F]{1,6}/.exec(input.slice(i, i + 6));
    if (hex) {
      const cp = Number.parseInt(hex[0], 16);
      out += cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? "\uFFFD" : String.fromCodePoint(cp);
      i += hex[0].length - 1;
      if (isCssSpace(input[i + 1])) i += input[i + 1] === "\r" && input[i + 2] === "\n" ? 2 : 1;
    } else if (input[i] === "\r" && input[i + 1] === "\n") {
      i += 1;
    } else if (!"\n\r\f".includes(input[i])) {
      out += input[i];
    }
  }
  return out;
}

function skipCssString(css: string, start: number): number {
  const quote = css[start];
  for (let i = start + 1; i < css.length; i += 1) {
    if (css[i] === "\\") i += css[i + 1] === "\r" && css[i + 2] === "\n" ? 2 : 1;
    else if (css[i] === quote) return i + 1;
    else if ("\n\r\f".includes(css[i])) return i;
  }
  return css.length;
}

function skipCssTrivia(css: string, start: number): number {
  let i = start;
  while (i < css.length) {
    if (isCssSpace(css[i])) i += 1;
    else if (css[i] === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 2;
    } else break;
  }
  return i;
}

// Escape angle brackets alongside quotes and backslashes so a rewritten URL cannot close an enclosing <style> element.
const formatCssUrl = (value: string) =>
  `url("${value
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("<", "\\3c ")
    .replaceAll(">", "\\3e ")
    .replace(/[\n\r\f]/g, (ch) => `\\${ch.charCodeAt(0).toString(16)} `)}")`;

/** Single-pass O(n) CSS scanner that rewrites only real `url(...)` tokens outside comments and strings. */
export function rewriteCssUrls(css: string, rewriteUrl: (rawUrl: string) => string | null): string {
  let out = "", last = 0, i = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipCssString(css, i);
      continue;
    }
    if ((ch === "u" || ch === "U") && css.slice(i, i + 4).toLowerCase() === "url(" && !isCssIdent(css[i - 1])) {
      let arg = skipCssTrivia(css, i + 4), decoded: string | null = null, tokenEnd = -1;
      if (css[arg] === '"' || css[arg] === "'") {
        const strEnd = skipCssString(css, arg);
        const close = strEnd > arg + 1 && css[strEnd - 1] === css[arg] ? skipCssTrivia(css, strEnd) : -1;
        if (close >= 0 && css[close] === ")") {
          decoded = decodeCssEscapes(css.slice(arg + 1, strEnd - 1));
          tokenEnd = close + 1;
        }
      } else {
        const start = arg;
        for (let depth = 1; arg < css.length; arg += 1) {
          if (css[arg] === "\\") arg += 1;
          else if (css[arg] === "(") depth += 1;
          else if (css[arg] === ")" && --depth === 0) {
            decoded = decodeCssEscapes(css.slice(start, arg));
            tokenEnd = arg + 1;
            break;
          } else if (isCssSpace(css[arg])) {
            const after = skipCssTrivia(css, arg);
            if (depth === 1 && css[after] === ")") {
              decoded = decodeCssEscapes(css.slice(start, arg));
              tokenEnd = after + 1;
            }
            break;
          }
        }
      }
      if (decoded !== null && tokenEnd > 0) {
        const replacement = rewriteUrl(decoded);
        if (replacement !== null) {
          out += css.slice(last, i) + formatCssUrl(replacement);
          last = tokenEnd;
        }
        i = tokenEnd;
        continue;
      }
    }
    i += 1;
  }
  return last === 0 ? css : out + css.slice(last);
}

/** Parse srcset candidates without splitting on commas embedded in data URLs or filenames. */
export function rewriteSrcset(srcset: string, rewriteUrl: (rawUrl: string) => string | null): string {
  const candidates: string[] = [];
  let changed = false, i = 0;
  while (i < srcset.length) {
    while (i < srcset.length && (isCssSpace(srcset[i]) || srcset[i] === ",")) i += 1;
    if (i >= srcset.length) break;
    const urlStart = i;
    while (i < srcset.length && !isCssSpace(srcset[i])) i += 1;
    let url = srcset.slice(urlStart, i), descriptor = "";
    if (url.endsWith(",")) {
      url = url.replace(/,+$/, "");
    } else {
      while (i < srcset.length && isCssSpace(srcset[i])) i += 1;
      const descStart = i;
      for (let depth = 0; i < srcset.length; i += 1) {
        if (srcset[i] === "(") depth += 1;
        else if (srcset[i] === ")" && depth > 0) depth -= 1;
        else if (srcset[i] === "," && depth === 0) break;
      }
      descriptor = srcset.slice(descStart, i).trim();
      if (srcset[i] === ",") i += 1;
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

function stripAndRewrite(
  doc: Document,
  rewriteUrl: (rawUrl: string) => string | null,
  urlSelector: string,
  urlAttrs: readonly string[],
  srcsetSelector: string,
  srcsetAttrs: readonly string[],
) {
  for (const base of doc.querySelectorAll("base")) base.remove();
  for (const meta of doc.querySelectorAll("meta[http-equiv]")) {
    const equiv = meta.getAttribute("http-equiv")?.trim().toLowerCase();
    if (equiv === "refresh" || equiv === "content-security-policy") meta.remove();
  }
  for (const el of doc.querySelectorAll(urlSelector)) {
    for (const attr of urlAttrs) {
      const raw = el.getAttribute(attr);
      const rewritten = raw !== null ? rewriteUrl(raw) : null;
      if (rewritten !== null) el.setAttribute(attr, rewritten);
    }
  }
  for (const el of doc.querySelectorAll(srcsetSelector)) {
    for (const attr of srcsetAttrs) {
      const raw = el.getAttribute(attr);
      if (raw) {
        const rewritten = rewriteSrcset(raw, rewriteUrl);
        if (rewritten !== raw) el.setAttribute(attr, rewritten);
      }
    }
  }
  for (const styleEl of doc.querySelectorAll("style")) {
    const raw = styleEl.textContent ?? "";
    const rewritten = rewriteCssUrls(raw, rewriteUrl);
    if (rewritten !== raw) styleEl.textContent = rewritten;
  }
  for (const el of doc.querySelectorAll("[style]")) {
    const raw = el.getAttribute("style") ?? "";
    const rewritten = rewriteCssUrls(raw, rewriteUrl);
    if (rewritten !== raw) el.setAttribute("style", rewritten);
  }
}

export function prepareIsolatedHtml(
  source: string,
  options?: { basePath?: string; resolvedImages?: ReadonlyMap<string, string | null> },
): PreparedHtmlDocument {
  const { source: bounded, truncated } = truncateHtmlPreview(source);
  const doc = new DOMParser().parseFromString(bounded, "text/html");
  const imagePaths = new Set<string>();
  const rewriteImage = (rawUrl: string): string | null => {
    if (!options?.basePath || !isLocalAssetPath(rawUrl)) return null;
    const resolved = resolveLocalAssetPath(options.basePath, rawUrl);
    if (!resolved) return null;
    imagePaths.add(resolved.path);
    const dataUrl = options.resolvedImages?.get(resolved.path);
    return dataUrl && SAFE_DATA_IMAGE_URL.test(dataUrl) ? dataUrl : null;
  };
  stripAndRewrite(doc, rewriteImage, "img[src]", ["src"], "img[srcset], picture source[srcset]", ["srcset"]);
  const cspMeta = doc.createElement("meta");
  cspMeta.setAttribute("http-equiv", "Content-Security-Policy");
  cspMeta.setAttribute("content", PREVIEW_CSP);
  doc.head.insertBefore(cspMeta, doc.head.firstChild);
  return { srcDoc: `<!doctype html>${doc.documentElement.outerHTML}`, truncated, imagePaths: [...imagePaths] };
}

/** Prepare HTML for the native loopback preview server: strip document overrides and rewrite root-relative URLs under the preview token path. */
export function prepareServerHtml(source: string, options?: { basePath?: string }): string {
  const doc = new DOMParser().parseFromString(source, "text/html");
  const baseDir = options?.basePath ? baseDirectoryOf(options.basePath) : "";
  const baseSegments = baseDir && baseDir !== "/" ? baseDir.split("/").filter(Boolean) : [];
  const rewriteRootRelative = (rawUrl: string): string | null => {
    const trimmed = rawUrl.trim();
    if (!options?.basePath || !trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
    const resolved = resolveLocalAssetPath(options.basePath, trimmed);
    if (!resolved?.rootRelative) return null;
    const segs = resolved.path.split("/").filter(Boolean);
    if (segs.length <= baseSegments.length || baseSegments.some((s, idx) => segs[idx] !== s)) return null;
    return `${segs.slice(baseSegments.length).map(encodeURIComponent).join("/")}${splitUrlSuffix(trimmed).suffix}`;
  };
  stripAndRewrite(
    doc,
    rewriteRootRelative,
    "[src], [href], [poster], [xlink\\:href]",
    ["src", "href", "poster", "xlink:href"],
    "[srcset], [imagesrcset]",
    ["srcset", "imagesrcset"],
  );
  return `<!doctype html>${doc.documentElement.outerHTML}`;
}
