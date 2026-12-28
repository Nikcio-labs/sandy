import { describe, expect, it } from "vite-plus/test";
import {
  isHtmlPath,
  MAX_HTML_PREVIEW_LENGTH,
  prepareIsolatedHtml,
} from "../common/lib/htmlPreview";

const SAMPLE_PNG_DATA =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
const SAMPLE_SVG_DATA =
  "data:image/svg+xml;base64," +
  btoa('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"></svg>');

describe("isHtmlPath", () => {
  it("recognizes .html and .htm extensions case-insensitively", () => {
    expect(isHtmlPath("/home/agent/index.html")).toBe(true);
    expect(isHtmlPath("/home/agent/PAGE.HTM")).toBe(true);
    expect(isHtmlPath("/home/agent/readme.md")).toBe(false);
    expect(isHtmlPath("/home/agent/app.tsx")).toBe(false);
  });
});

describe("prepareIsolatedHtml", () => {
  it("preserves external https scripts/styles/images and inline scripts while stripping base/refresh/csp overrides", () => {
    const { srcDoc } = prepareIsolatedHtml(
      [
        "<!doctype html><html><head>",
        '<meta http-equiv="refresh" content="0;url=https://evil.example">',
        '<meta http-equiv="Content-Security-Policy" content="default-src *">',
        '<base href="https://evil.example/">',
        '<link rel="stylesheet" href="https://cdn.example.com/app.css">',
        '<script src="https://cdn.example.com/app.js"></script>',
        "</head><body>",
        '<script>window.__ran = true;</script>',
        '<img src="https://cdn.example.com/banner.png" alt="banner">',
        '<p style="color: #b7460c;">Styled</p>',
        "</body></html>",
      ].join(""),
    );

    const parsed = new DOMParser().parseFromString(srcDoc, "text/html");
    expect(parsed.querySelector("base")).toBeNull();
    expect(parsed.querySelector('meta[http-equiv="refresh"]')).toBeNull();
    const cspMetas = parsed.querySelectorAll('meta[http-equiv="Content-Security-Policy"]');
    expect(cspMetas).toHaveLength(1);
    const csp = cspMetas[0].getAttribute("content") ?? "";
    expect(csp).toContain("script-src 'unsafe-inline' 'unsafe-eval' https: data: blob:");
    expect(csp).toContain("connect-src https:;");
    expect(csp).not.toContain("connect-src https: http:");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("form-action 'none'");

    expect(parsed.querySelector('link[href="https://cdn.example.com/app.css"]')).not.toBeNull();
    expect(parsed.querySelector('script[src="https://cdn.example.com/app.js"]')).not.toBeNull();
    expect(parsed.querySelector("body script")?.textContent).toContain("window.__ran = true");
    expect(parsed.querySelector('img[src="https://cdn.example.com/banner.png"]')).not.toBeNull();
    expect(parsed.querySelector("p")?.getAttribute("style")).toContain("#b7460c");
  });

  it("resolves local relative images in img src, srcset, style tags, and inline styles", () => {
    const resolved = new Map<string, string | null>([
      ["/home/agent/logo.svg", SAMPLE_SVG_DATA],
      ["/home/agent/bg.png", SAMPLE_PNG_DATA],
    ]);
    const { srcDoc, imagePaths } = prepareIsolatedHtml(
      [
        "<html><head><style>",
        ".hero { background-image: url('./bg.png'); }",
        "</style></head><body>",
        '<img id="local" src="./logo.svg" alt="local">',
        `<img id="data" src="${SAMPLE_PNG_DATA}" alt="data">`,
        '<picture><source id="srcset" srcset="./bg.png 1x, https://cdn.example.com/bg@2x.png 2x"><img id="pic" src="./logo.svg"></picture>',
        '<div id="inline" style="background: url(bg.png) no-repeat;"></div>',
        "</body></html>",
      ].join(""),
      { basePath: "/home/agent/index.html", resolvedImages: resolved },
    );

    expect(imagePaths.sort()).toEqual(["/home/agent/bg.png", "/home/agent/logo.svg"]);
    const parsed = new DOMParser().parseFromString(srcDoc, "text/html");
    expect(parsed.querySelector("#local")?.getAttribute("src")).toBe(SAMPLE_SVG_DATA);
    expect(parsed.querySelector("#data")?.getAttribute("src")).toBe(SAMPLE_PNG_DATA);
    expect(parsed.querySelector("#srcset")?.getAttribute("srcset")).toBe(
      `${SAMPLE_PNG_DATA} 1x, https://cdn.example.com/bg@2x.png 2x`,
    );
    expect(parsed.querySelector("style")?.textContent).toContain(`url("${SAMPLE_PNG_DATA}")`);
    expect(parsed.querySelector("#inline")?.getAttribute("style")).toContain(
      `url("${SAMPLE_PNG_DATA}")`,
    );
  });

  it("truncates documents longer than MAX_HTML_PREVIEW_LENGTH", () => {
    const huge = `<p>${"a".repeat(MAX_HTML_PREVIEW_LENGTH + 50)}</p>`;
    const result = prepareIsolatedHtml(huge);
    expect(result.truncated).toBe(true);
    expect(result.srcDoc.length).toBeLessThan(huge.length + 1000);
  });
});
