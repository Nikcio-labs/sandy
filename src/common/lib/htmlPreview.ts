import DOMPurify from "dompurify";
import { resolveSandboxPath } from "./markdown";

export const MAX_HTML_PREVIEW_LENGTH = 500_000;

const HTML_EXTENSION = /\.(?:html|htm)$/i;
const VALID_NONCE = /^[A-Za-z0-9+/=_-]+$/;
const SAFE_DATA_IMAGE_URL =
  /^data:image\/(?:png|jpeg|jpg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon|svg\+xml)(?:[;,])/i;
const SAFE_CSS_DATA_URL =
  /^data:(?:image\/(?:png|jpeg|jpg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon|svg\+xml)|font\/(?:woff2?|ttf|otf)|application\/font-woff2?)(?:[;,])/i;
const SCHEME_PREFIX = /^[a-zA-Z][a-zA-Z\d+.-]*:/;

const FORBID_TAGS = [
  "script",
  "noscript",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "applet",
  "base",
  "meta",
  "link",
  "audio",
  "video",
  "source",
  "track",
  "portal",
  "foreignObject",
  "use",
  "animate",
  "animateMotion",
  "animateTransform",
  "set",
  "template",
];

const FORBID_ATTR = [
  "action",
  "formaction",
  "target",
  "download",
  "ping",
  "srcdoc",
  "srcset",
  "poster",
  "background",
  "dynsrc",
  "lowsrc",
];

const BASE_PREVIEW_CSS =
  ":root { color-scheme: light; } html, body { margin: 0; background: #ffffff; color: #1b1a17; font-family: system-ui, -apple-system, sans-serif; } body { padding: 16px; }";

export interface PreparedHtmlDocument {
  srcDoc: string;
  truncated: boolean;
  imagePaths: string[];
}

export function isHtmlPath(path: string): boolean {
  return HTML_EXTENSION.test(path);
}

function isSafeNonce(nonce: string | undefined): nonce is string {
  return Boolean(nonce && nonce !== "__TAURI_STYLE_NONCE__" && VALID_NONCE.test(nonce));
}

function sanitizeCssUrl(rawValue: string): string {
  const trimmed = rawValue.trim();
  let unquoted = trimmed;
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    unquoted = trimmed.slice(1, -1).trim();
  }
  if (SAFE_CSS_DATA_URL.test(unquoted) && !/["'()\\]/.test(unquoted)) {
    return `url("${unquoted}")`;
  }
  return "none";
}

function sanitizeCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/@import\b[^;\n]*(?:;|$)/gi, "")
    .replace(/expression\s*\([^)]*\)/gi, "none")
    .replace(/-moz-binding\s*:[^;}\n]*/gi, "")
    .replace(/behavior\s*:[^;}\n]*/gi, "")
    .replace(/url\s*\(([^)]*)\)/gi, (_match, inner: string) => sanitizeCssUrl(inner))
    .replace(/<!--|-->/g, "")
    .replace(/<\//g, "<\\/");
}

function isRelativeOrSandboxPath(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("#")) return false;
  if (SCHEME_PREFIX.test(trimmed)) return false;
  return true;
}

function scrubElementAttributes(element: Element) {
  const namesToRemove: string[] = [];
  for (const attr of element.attributes) {
    if (attr.name.toLowerCase().startsWith("on")) {
      namesToRemove.push(attr.name);
    }
  }
  for (const name of namesToRemove) element.removeAttribute(name);
}

export function prepareIsolatedHtml(
  source: string,
  options?: {
    basePath?: string;
    resolvedImages?: ReadonlyMap<string, string | null>;
    styleNonce?: string;
  },
): PreparedHtmlDocument {
  const truncated = source.length > MAX_HTML_PREVIEW_LENGTH;
  const slice = truncated ? source.slice(0, MAX_HTML_PREVIEW_LENGTH) : source;
  const root = DOMPurify.sanitize(slice, {
    RETURN_DOM: true,
    WHOLE_DOCUMENT: true,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    FORBID_TAGS,
    FORBID_ATTR,
  });
  if (!root) return { srcDoc: "", truncated, imagePaths: [] };
  const body = root.querySelector("body") ?? root;

  const collectedCss: string[] = [BASE_PREVIEW_CSS];
  for (const styleEl of root.querySelectorAll("style")) {
    const css = sanitizeCss(styleEl.textContent ?? "").trim();
    if (css) collectedCss.push(css);
    styleEl.remove();
  }

  let hoistedIndex = 0;
  for (const element of body.querySelectorAll("[style]")) {
    const rawStyle = element.getAttribute("style") ?? "";
    element.removeAttribute("style");
    const sanitized = sanitizeCss(rawStyle).trim();
    if (sanitized) {
      const className = `hp-s${hoistedIndex++}`;
      element.classList.add(className);
      collectedCss.push(`.${className} { ${sanitized} }`);
    }
  }

  const imagePaths = new Set<string>();
  for (const img of body.querySelectorAll("img")) {
    img.removeAttribute("srcset");
    img.removeAttribute("sizes");
    const rawSrc = img.getAttribute("src")?.trim() ?? "";
    if (!rawSrc) {
      img.removeAttribute("src");
      continue;
    }
    if (SAFE_DATA_IMAGE_URL.test(rawSrc)) {
      img.setAttribute("src", rawSrc);
      continue;
    }
    if (options?.basePath && isRelativeOrSandboxPath(rawSrc)) {
      const resolved = resolveSandboxPath(options.basePath, rawSrc);
      imagePaths.add(resolved);
      const dataUrl = options.resolvedImages?.get(resolved);
      if (dataUrl && SAFE_DATA_IMAGE_URL.test(dataUrl)) {
        img.setAttribute("src", dataUrl);
      } else {
        img.removeAttribute("src");
      }
      continue;
    }
    img.removeAttribute("src");
  }

  for (const link of body.querySelectorAll("a, area")) {
    const href = link.getAttribute("href")?.trim() ?? "";
    if (!href.startsWith("#")) {
      link.removeAttribute("href");
      if (!link.getAttribute("title")) {
        link.setAttribute("title", "Links are disabled in isolated HTML preview.");
      }
    }
  }

  for (const element of body.querySelectorAll("[href], [xlink\\:href]")) {
    const tag = element.tagName.toLowerCase();
    if (tag === "a" || tag === "area") continue;
    for (const attrName of ["href", "xlink:href"]) {
      const value = element.getAttribute(attrName)?.trim();
      if (value !== undefined && !value.startsWith("#")) {
        element.removeAttribute(attrName);
      }
    }
  }

  for (const element of body.querySelectorAll("*")) {
    scrubElementAttributes(element);
  }

  const nonce = options?.styleNonce;
  const validNonce = isSafeNonce(nonce) ? nonce : undefined;
  const styleDirective = validNonce ? `style-src 'nonce-${validNonce}'` : "style-src 'unsafe-inline'";
  const nonceAttr = validNonce ? ` nonce="${validNonce}"` : "";
  const csp = [
    "default-src 'none'",
    styleDirective,
    "img-src data:",
    "font-src data:",
    "media-src 'none'",
    "script-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");

  const srcDoc = [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    `<style${nonceAttr}>${collectedCss.join("\n")}</style>`,
    "</head>",
    `<body>${body.innerHTML}</body>`,
    "</html>",
  ].join("");

  return { srcDoc, truncated, imagePaths: [...imagePaths] };
}
