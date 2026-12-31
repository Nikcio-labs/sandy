import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { HtmlView } from "../common/components/HtmlView";
import {
  isHtmlPath,
  MAX_HTML_PREVIEW_LENGTH,
  prepareIsolatedHtml,
  prepareServerHtml,
  resolveLocalAssetPath,
  rewriteCssUrls,
  rewriteSrcset,
  truncateHtmlPreview,
} from "../common/lib/htmlPreview";
import { installTauri } from "./mount";
import { waitFor } from "./wait";

describe("htmlPreview helpers", () => {
  it("detects HTML extensions and truncates without splitting surrogate pairs", () => {
    expect(isHtmlPath("/home/agent/index.html")).toBe(true);
    expect(isHtmlPath("/home/agent/PAGE.HTM")).toBe(true);
    expect(isHtmlPath("/home/agent/README.md")).toBe(false);

    const exact = truncateHtmlPreview("<p>ok</p>");
    expect(exact).toEqual({ source: "<p>ok</p>", truncated: false });

    const withEmoji = "a".repeat(MAX_HTML_PREVIEW_LENGTH - 1) + "\uD83D\uDE00";
    const cut = truncateHtmlPreview(withEmoji);
    expect(cut.truncated).toBe(true);
    expect(cut.source.length).toBe(MAX_HTML_PREVIEW_LENGTH - 1);
  });

  it("confines local asset resolution to the HTML file directory and rejects traversal, dotfiles, and encoded slashes", () => {
    const base = "/home/agent/site/index.html";
    expect(resolveLocalAssetPath(base, "./logo.svg")).toEqual({
      path: "/home/agent/site/logo.svg",
      rootRelative: false,
    });
    expect(resolveLocalAssetPath(base, "/assets/logo.svg?v=1")).toEqual({
      path: "/home/agent/site/assets/logo.svg",
      rootRelative: true,
    });
    expect(resolveLocalAssetPath(base, "images/../logo.svg")).toEqual({
      path: "/home/agent/site/logo.svg",
      rootRelative: false,
    });
    for (const bad of [
      "../secret.svg",
      "/../secret.svg",
      "../../../../etc/passwd",
      "%2Fetc/passwd",
      "assets%2F..%2Fsecret.png",
      "assets%5Csecret.png",
      "a\\b.png",
      ".env",
      "assets/.hidden/logo.svg",
      "https://cdn.example.com/logo.svg",
      "//cdn.example.com/logo.svg",
      "data:image/png;base64,AAAA",
      "#section",
    ]) {
      expect(resolveLocalAssetPath(base, bad), bad).toBeNull();
    }
  });

  it("rewrites srcset without breaking commas inside data URLs and rewrites CSS urls safely in O(n)", () => {
    const dataUrl = "data:image/svg+xml;base64,PHN2Zy8+";
    expect(
      rewriteSrcset(`${dataUrl} 1x, ./hero.png 2x`, (u) => (u === "./hero.png" ? "assets/hero.png" : null)),
    ).toBe(`${dataUrl} 1x, assets/hero.png 2x`);

    const css = `
      /* url(/ignored-comment.png) */
      .a::before { content: "url(/ignored-string.png)"; }
      .b { background: url('/assets/bg.png'); mask: url(/assets/m.svg); }
    `;
    const rewritten = rewriteCssUrls(css, (u) => (u.startsWith("/assets/") ? u.slice(1) : null));
    expect(rewritten).toContain("url(/ignored-comment.png)");
    expect(rewritten).toContain('"url(/ignored-string.png)"');
    expect(rewritten).toContain('url("assets/bg.png")');
    expect(rewritten).toContain('url("assets/m.svg")');

    const start = performance.now();
    rewriteCssUrls(`/* ${"a".repeat(200_000)} */ .x { background: url(/a.png); }`, () => null);
    expect(performance.now() - start).toBeLessThan(300);
  });

  it("strips base/CSP/refresh overrides, prevents </style> breakout, and prepares server & fallback HTML", () => {
    const source = [
      "<!doctype html><html><head>",
      '<base href="https://evil.example/">',
      '<meta http-equiv="refresh" content="0;url=https://evil.example">',
      '<meta http-equiv="Content-Security-Policy" content="default-src *">',
      '<script src="https://cdn.example.com/app.js"></script>',
      '<style>.hero { background: url("/assets/hero.png"); } .x { background: url("/\\3c /style\\3e <script>alert(1)</script>"); }</style>',
      "</head><body>",
      '<img src="/assets/logo.svg" srcset="/assets/logo.svg 1x, https://cdn.example.com/x.png 2x">',
      '<a href="/docs/page.html#top">Docs</a>',
      "</body></html>",
    ].join("");

    const serverHtml = prepareServerHtml(source, { basePath: "/home/agent/site/index.html" });
    expect(serverHtml.toLowerCase()).not.toContain("<base");
    expect(serverHtml.toLowerCase()).not.toContain('http-equiv="refresh"');
    expect(serverHtml.toLowerCase()).not.toContain('http-equiv="content-security-policy"');
    expect(serverHtml).toContain('src="https://cdn.example.com/app.js"');
    expect(serverHtml).toContain('src="assets/logo.svg"');
    expect(serverHtml).toContain('href="docs/page.html#top"');
    expect(serverHtml).toContain('url("assets/hero.png")');
    expect(serverHtml).not.toContain("</style><script>alert(1)");

    const dataUrl = "data:image/svg+xml;base64,PHN2Zy8+";
    const isolated = prepareIsolatedHtml(source, {
      basePath: "/home/agent/site/index.html",
      resolvedImages: new Map([["/home/agent/site/assets/logo.svg", dataUrl]]),
    });
    expect(isolated.imagePaths).toContain("/home/agent/site/assets/logo.svg");
    expect(isolated.srcDoc).toContain('http-equiv="Content-Security-Policy"');
    expect(isolated.srcDoc).toContain("connect-src https:");
    expect(isolated.srcDoc).toContain("base-uri 'none'");
    expect(isolated.srcDoc).toContain(`src="${dataUrl}"`);
  });
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(node: React.ReactNode) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  host?.remove();
  host = null;
});

describe("HtmlView", () => {
  it("registers sanitized server previews, closes handles on supersede/hide/unmount, and keeps iframe sandboxed", async () => {
    const mock = installTauri();
    const registered: { html: string; id: string }[] = [];
    const closed: string[] = [];
    let seq = 0;
    let resolvePending: ((value: { id: string; url: string }) => void) | null = null;

    mock.handle("desktop_html_preview", ({ html }) => {
      seq += 1;
      const id = `preview-${seq}`;
      registered.push({ html: String(html), id });
      if (seq === 2) {
        return new Promise((resolve) => {
          resolvePending = resolve;
        });
      }
      return { id, url: `http://127.0.0.1:43210/${id}/index.html` };
    });
    mock.handle("desktop_html_preview_close", ({ id }) => {
      closed.push(String(id));
    });

    const el = mount(
      <HtmlView
        source={'<base href="https://evil.example/"><img src="/logo.svg">'}
        sandbox="web"
        basePath="/home/agent/index.html"
      />,
    );
    await waitFor(() => !!el.querySelector("iframe[src]"));
    const iframe = el.querySelector<HTMLIFrameElement>("iframe")!;
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
    expect(iframe.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(iframe.getAttribute("allow")).toBe("");
    expect(registered[0].html).toContain('src="logo.svg"');
    expect(registered[0].html.toLowerCase()).not.toContain("<base");

    // Trigger a pending second registration, then hide before it resolves to verify abandoned handles close.
    act(() =>
      root!.render(
        <HtmlView source="<p>v2</p>" sandbox="web" basePath="/home/agent/index.html" active />,
      ),
    );
    await waitFor(() => registered.length === 2);
    act(() =>
      root!.render(
        <HtmlView source="<p>v2</p>" sandbox="web" basePath="/home/agent/index.html" active={false} />,
      ),
    );
    expect(closed).toContain("preview-1");
    await act(async () => {
      resolvePending!({ id: "preview-2", url: "http://127.0.0.1:43210/preview-2/index.html" });
      await Promise.resolve();
    });
    await waitFor(() => closed.includes("preview-2"));
  });

  it("falls back to srcDoc in browser mode and shows retryable unavailable state in native shell", async () => {
    const mock = installTauri();
    mock.handle("desktop_html_preview", () => null);
    const el = mount(
      <HtmlView
        source='<img src="./logo.svg" alt="Logo">'
        sandbox="web"
        basePath="/home/agent/index.html"
        resolveImage={async () => "data:image/svg+xml;base64,PHN2Zy8+"}
      />,
    );
    await waitFor(() => !!el.querySelector("iframe[srcdoc]"));
    expect(el.querySelector("iframe")!.getAttribute("srcdoc")).toContain(
      "data:image/svg+xml;base64,PHN2Zy8+",
    );

    // Simulate packaged Tauri shell (no __sandyBrowserMock flag): fallback must be disabled.
    const internals = (window as unknown as Record<string, { __sandyBrowserMock?: boolean }>)
      .__TAURI_INTERNALS__;
    const prevFlag = internals.__sandyBrowserMock;
    delete internals.__sandyBrowserMock;
    try {
      let attempts = 0;
      mock.handle("desktop_html_preview", () => {
        attempts += 1;
        return attempts === 1 ? null : { id: "ok", url: "http://127.0.0.1:43210/ok/index.html" };
      });
      act(() =>
        root!.render(
          <HtmlView source="<p>hello</p>" sandbox="web" basePath="/home/agent/other.html" />,
        ),
      );
      await waitFor(() => !!el.querySelector(".html-unavailable"));
      expect(el.querySelector("iframe")).toBeNull();
      act(() => el.querySelector<HTMLButtonElement>(".html-unavailable button")!.click());
      await waitFor(() => !!el.querySelector("iframe[src]"));
    } finally {
      internals.__sandyBrowserMock = prevFlag;
    }
  });
});
