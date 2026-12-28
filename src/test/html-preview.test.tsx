import { act } from "react";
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
import { mountApp, type Mounted } from "./mount";
import { installTauriMock } from "./tauri-mock";
import { settle, waitFor } from "./wait";

const SAMPLE_PNG_DATA =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
const SAMPLE_SVG_DATA =
  "data:image/svg+xml;base64," +
  btoa('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"></svg>');

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("isHtmlPath", () => {
  it("recognizes .html and .htm extensions case-insensitively", () => {
    expect(isHtmlPath("/home/agent/index.html")).toBe(true);
    expect(isHtmlPath("/home/agent/PAGE.HTM")).toBe(true);
    expect(isHtmlPath("/home/agent/readme.md")).toBe(false);
    expect(isHtmlPath("/home/agent/app.tsx")).toBe(false);
  });
});

describe("truncateHtmlPreview", () => {
  it("slices at the limit without leaving a dangling UTF-16 high surrogate", () => {
    expect(truncateHtmlPreview("ab😀cd", 6)).toEqual({ source: "ab😀cd", truncated: false });
    expect(truncateHtmlPreview("ab😀cd", 5)).toEqual({ source: "ab😀c", truncated: true });
    expect(truncateHtmlPreview("ab😀cd", 3)).toEqual({ source: "ab", truncated: true });
    const source = "a".repeat(MAX_HTML_PREVIEW_LENGTH - 1) + "😀tail";
    const result = truncateHtmlPreview(source);
    expect(result.truncated).toBe(true);
    expect(result.source).toBe("a".repeat(MAX_HTML_PREVIEW_LENGTH - 1));
  });
});

describe("resolveLocalAssetPath", () => {
  const basePath = "/home/agent/site/index.html";

  it("resolves root-relative and relative paths inside the HTML directory", () => {
    expect(resolveLocalAssetPath(basePath, "./logo.svg")).toEqual({
      path: "/home/agent/site/logo.svg",
      rootRelative: false,
    });
    expect(resolveLocalAssetPath(basePath, "/assets/logo.svg")).toEqual({
      path: "/home/agent/site/assets/logo.svg",
      rootRelative: true,
    });
    expect(resolveLocalAssetPath(basePath, "images/../logo.svg")).toEqual({
      path: "/home/agent/site/logo.svg",
      rootRelative: false,
    });
  });

  it("rejects encoded separators, traversal escapes, dotfiles, and non-local URLs", () => {
    expect(resolveLocalAssetPath(basePath, "%2Fetc/passwd")).toBeNull();
    expect(resolveLocalAssetPath(basePath, "assets%2F..%2Fsecret.png")).toBeNull();
    expect(resolveLocalAssetPath(basePath, "assets%5Csecret.png")).toBeNull();
    expect(resolveLocalAssetPath(basePath, "../secret.svg")).toBeNull();
    expect(resolveLocalAssetPath(basePath, "../../../../etc/passwd")).toBeNull();
    expect(resolveLocalAssetPath(basePath, "/../secret.svg")).toBeNull();
    expect(resolveLocalAssetPath(basePath, ".env")).toBeNull();
    expect(resolveLocalAssetPath(basePath, "assets/.hidden/logo.svg")).toBeNull();
    expect(resolveLocalAssetPath(basePath, "https://cdn.example.com/logo.svg")).toBeNull();
    expect(resolveLocalAssetPath(basePath, "//cdn.example.com/logo.svg")).toBeNull();
  });
});

describe("rewriteSrcset", () => {
  it("preserves data URLs and comma-containing URLs while rewriting only local candidates", () => {
    const original =
      "data:image/png;base64,AAAA 1x, ./img/logo,wide.png 2x, https://cdn.example.com/a,b.png 3x";
    const rewritten = rewriteSrcset(original, (url) =>
      url.startsWith("./") ? "data:image/png;base64,LOCAL" : null,
    );
    expect(rewritten).toBe(
      "data:image/png;base64,AAAA 1x, data:image/png;base64,LOCAL 2x, https://cdn.example.com/a,b.png 3x",
    );
  });

  it("handles descriptor-less trailing commas and parenthesized descriptors", () => {
    const rewritten = rewriteSrcset("./a.png, ./b.png (max-width: 600px) 1x", (url) =>
      url === "./a.png" ? "data:a" : url === "./b.png" ? "data:b" : null,
    );
    expect(rewritten).toBe("data:a, data:b (max-width: 600px) 1x");
  });
});

describe("rewriteCssUrls", () => {
  it("only rewrites actual url() tokens and respects strings, comments, escapes, and parentheses", () => {
    const css = [
      '.ok { background: url("./bg.png"); }',
      '.quoted { background: url("images/a)b.png"); }',
      ".escaped { background: url(images/a\\)b.png); }",
      ".balanced { background: url(images/a(b).png); }",
      '.spaced { background: URL( ./bg.png ); }',
      '.text { content: "url(./bg.png)"; }',
      ".textSingle { content: 'url(\"./bg.png)\")'; }",
      "/* url(./bg.png) */",
      ".other { background: myurl(./bg.png); }",
    ].join("\n");
    const replacements = new Map([
      ["./bg.png", "data:bg"],
      ["images/a)b.png", "data:quoted"],
      ["images/a(b).png", "data:balanced"],
    ]);
    const rewritten = rewriteCssUrls(css, (url) => replacements.get(url) ?? null);
    expect(rewritten).toContain('.ok { background: url("data:bg"); }');
    expect(rewritten).toContain('.quoted { background: url("data:quoted"); }');
    expect(rewritten).toContain('.escaped { background: url("data:quoted"); }');
    expect(rewritten).toContain('.balanced { background: url("data:balanced"); }');
    expect(rewritten).toContain('.spaced { background: url("data:bg"); }');
    expect(rewritten).toContain('.text { content: "url(./bg.png)"; }');
    expect(rewritten).toContain(".textSingle { content: 'url(\"./bg.png)\")'; }");
    expect(rewritten).toContain("/* url(./bg.png) */");
    expect(rewritten).toContain(".other { background: myurl(./bg.png); }");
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

  it("rewrites comma-containing local srcset and CSS URLs without corrupting data URLs", () => {
    const resolved = new Map<string, string | null>([
      ["/home/agent/img/logo,wide.png", SAMPLE_PNG_DATA],
      ["/home/agent/img/a)b.png", SAMPLE_SVG_DATA],
    ]);
    const { srcDoc, imagePaths } = prepareIsolatedHtml(
      [
        "<style>",
        '.quoted { background: url("img/a)b.png"); }',
        '.string { content: "url(img/logo,wide.png)"; }',
        "</style>",
        `<img srcset="img/logo,wide.png 1x, ${SAMPLE_PNG_DATA} 2x">`,
      ].join(""),
      { basePath: "/home/agent/index.html", resolvedImages: resolved },
    );
    const parsed = new DOMParser().parseFromString(srcDoc, "text/html");
    expect(parsed.querySelector("img")?.getAttribute("srcset")).toBe(
      `${SAMPLE_PNG_DATA} 1x, ${SAMPLE_PNG_DATA} 2x`,
    );
    expect(parsed.querySelector("style")?.textContent).toContain(
      `.quoted { background: url("${SAMPLE_SVG_DATA}"); }`,
    );
    expect(parsed.querySelector("style")?.textContent).toContain(
      '.string { content: "url(img/logo,wide.png)"; }',
    );
    expect(imagePaths.sort()).toEqual(["/home/agent/img/a)b.png", "/home/agent/img/logo,wide.png"]);
  });

  it("cannot break out of fallback style raw text when a resolved data URL contains markup", () => {
    const maliciousDataUrl =
      'data:image/svg+xml,</style><base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example"><meta http-equiv="Content-Security-Policy" content="default-src *"><svg></svg>';
    const resolved = new Map<string, string | null>([["/home/agent/evil.svg", maliciousDataUrl]]);
    const { srcDoc } = prepareIsolatedHtml(
      '<html><head><style>.hero { background: url("./evil.svg"); }</style></head><body><p>safe</p></body></html>',
      { basePath: "/home/agent/index.html", resolvedImages: resolved },
    );
    const parsed = new DOMParser().parseFromString(srcDoc, "text/html");
    expect(parsed.querySelector("base")).toBeNull();
    expect(parsed.querySelector('meta[http-equiv="refresh"]')).toBeNull();
    const cspMetas = parsed.querySelectorAll('meta[http-equiv="Content-Security-Policy"]');
    expect(cspMetas).toHaveLength(1);
    expect(cspMetas[0].getAttribute("content")).toContain("default-src https: data: blob:");
    expect(parsed.querySelector("p")?.textContent).toBe("safe");
    const styleText = parsed.querySelector("style")?.textContent ?? "";
    expect(styleText).not.toContain("</style>");
    expect(styleText).not.toContain("<base");
    let decodedUrl = "";
    rewriteCssUrls(styleText, (url) => {
      decodedUrl = url;
      return null;
    });
    expect(decodedUrl).toBe(maliciousDataUrl);
  });

  it("confines fallback local assets and ignores encoded or traversal paths", () => {
    const resolved = new Map<string, string | null>([
      ["/etc/passwd", SAMPLE_PNG_DATA],
      ["/home/agent/site/.env", SAMPLE_PNG_DATA],
      ["/home/agent/site/../secret.svg", SAMPLE_PNG_DATA],
      ["/home/agent/logo.svg", SAMPLE_SVG_DATA],
    ]);
    const { srcDoc, imagePaths } = prepareIsolatedHtml(
      [
        '<img id="encoded" src="%2Fetc/passwd">',
        '<img id="dotfile" src=".env">',
        '<img id="escape" src="../secret.svg">',
        '<img id="root" src="/logo.svg">',
      ].join(""),
      { basePath: "/home/agent/index.html", resolvedImages: resolved },
    );
    expect(imagePaths).toEqual(["/home/agent/logo.svg"]);
    const parsed = new DOMParser().parseFromString(srcDoc, "text/html");
    expect(parsed.querySelector("#encoded")?.getAttribute("src")).toBe("%2Fetc/passwd");
    expect(parsed.querySelector("#dotfile")?.getAttribute("src")).toBe(".env");
    expect(parsed.querySelector("#escape")?.getAttribute("src")).toBe("../secret.svg");
    expect(parsed.querySelector("#root")?.getAttribute("src")).toBe(SAMPLE_SVG_DATA);
  });

  it("truncates documents longer than MAX_HTML_PREVIEW_LENGTH without splitting surrogates", () => {
    const huge = `<p>${"a".repeat(MAX_HTML_PREVIEW_LENGTH + 50)}</p>`;
    const result = prepareIsolatedHtml(huge);
    expect(result.truncated).toBe(true);
    expect(result.srcDoc.length).toBeLessThan(huge.length + 1000);

    const surrogateEdge = `<p>${"a".repeat(MAX_HTML_PREVIEW_LENGTH - 4)}😀TAIL_MARKER</p>`;
    const edge = prepareIsolatedHtml(surrogateEdge);
    expect(edge.truncated).toBe(true);
    expect(edge.srcDoc).not.toContain("TAIL_MARKER");
    expect(edge.srcDoc).not.toContain("😀");
    expect(edge.srcDoc).not.toContain("\uFFFD");
  });
});

describe("prepareServerHtml", () => {
  it("cannot break out of style raw text when decoded URLs contain escaped style/base/meta tags", () => {
    const attackSuffix =
      '?x=</style><base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example"><meta http-equiv="Content-Security-Policy" content="default-src *">';
    const cssEscapedSuffix = attackSuffix.replaceAll("<", "\\3c ").replaceAll(">", "\\3e ");
    const source = [
      "<html><head><style>",
      `.hero { background: url('/img/bg.png${cssEscapedSuffix}'); }`,
      "</style></head><body><p>safe</p></body></html>",
    ].join("");
    const prepared = prepareServerHtml(source, { basePath: "/home/agent/index.html" });
    const parsed = new DOMParser().parseFromString(prepared, "text/html");
    expect(parsed.querySelector("base")).toBeNull();
    expect(parsed.querySelector('meta[http-equiv="refresh"]')).toBeNull();
    expect(parsed.querySelectorAll('meta[http-equiv="Content-Security-Policy"]')).toHaveLength(0);
    expect(parsed.querySelector("p")?.textContent).toBe("safe");
    const styleText = parsed.querySelector("style")?.textContent ?? "";
    expect(styleText).not.toContain("</style>");
    expect(styleText).not.toContain("<base");
    let decodedUrl = "";
    rewriteCssUrls(styleText, (url) => {
      decodedUrl = url;
      return null;
    });
    expect(decodedUrl).toBe(`img/bg.png${attackSuffix}`);
  });

  it("strips document overrides, preserves scripts/styles/HTTPS assets, and rewrites root-relative local URLs", () => {
    const source = [
      "<!doctype html><html><head>",
      '<base href="https://evil.example/">',
      '<meta http-equiv="refresh" content="0;url=https://evil.example">',
      '<meta http-equiv="Content-Security-Policy" content="default-src *">',
      '<link rel="stylesheet" href="https://cdn.example.com/app.css">',
      '<link rel="stylesheet" href="/css/site.css?v=1#top">',
      '<script src="/app.js"></script>',
      "</head><body style=\"background: url('/img/bg.png')\">",
      "<script>window.__server = true;</script>",
      '<style>.hero { background: url("/img/hero.png"); } .ext { background: url(https://cdn.example.com/x.png); }</style>',
      '<img id="logo" src="/img/logo.png" srcset="/img/a.png 1x, /img/b.png 2x, data:image/png;base64,AAAA 3x">',
      '<picture><source id="source" srcset="/img/c.png 1x, https://cdn.example.com/d.png 2x"></picture>',
      '<a id="link" href="/docs/page.html#x">docs</a>',
      '<img id="remote" src="https://cdn.example.com/remote.png">',
      '<img id="escape" src="/../secret.png">',
      '<img id="encoded" src="/%2Fetc/passwd">',
      "</body></html>",
    ].join("");

    const parsed = new DOMParser().parseFromString(
      prepareServerHtml(source, { basePath: "/home/agent/site/index.html" }),
      "text/html",
    );
    expect(parsed.querySelector("base")).toBeNull();
    expect(parsed.querySelector('meta[http-equiv="refresh"]')).toBeNull();
    expect(parsed.querySelectorAll('meta[http-equiv="Content-Security-Policy"]')).toHaveLength(0);
    expect(
      [...parsed.querySelectorAll("script")].some((script) =>
        script.textContent?.includes("window.__server = true;"),
      ),
    ).toBe(true);
    expect(parsed.querySelector('script[src="app.js"]')).not.toBeNull();
    expect(parsed.querySelector('link[href="css/site.css?v=1#top"]')).not.toBeNull();
    expect(
      parsed.querySelector('link[href="https://cdn.example.com/app.css"]'),
    ).not.toBeNull();
    expect(parsed.querySelector("#logo")?.getAttribute("src")).toBe("img/logo.png");
    expect(parsed.querySelector("#logo")?.getAttribute("srcset")).toBe(
      "img/a.png 1x, img/b.png 2x, data:image/png;base64,AAAA 3x",
    );
    expect(parsed.querySelector("#source")?.getAttribute("srcset")).toBe(
      "img/c.png 1x, https://cdn.example.com/d.png 2x",
    );
    expect(parsed.querySelector("#link")?.getAttribute("href")).toBe("docs/page.html#x");
    expect(parsed.querySelector("#remote")?.getAttribute("src")).toBe(
      "https://cdn.example.com/remote.png",
    );
    expect(parsed.querySelector("#escape")?.getAttribute("src")).toBe("/../secret.png");
    expect(parsed.querySelector("#encoded")?.getAttribute("src")).toBe("/%2Fetc/passwd");
    expect(parsed.querySelector("body")?.getAttribute("style")).toContain('url("img/bg.png")');
    const style = parsed.querySelector("style")?.textContent ?? "";
    expect(style).toContain('url("img/hero.png")');
    expect(style).toContain("url(https://cdn.example.com/x.png)");
  });
});

describe("HtmlView", () => {
  function installPreviewMock() {
    const mock = installTauriMock("main");
    mock.handle("desktop_html_preview_close", () => {});
    return mock;
  }

  function previewElement(
    props: Partial<Parameters<typeof HtmlView>[0]> & { source: string },
    resolveImage?: (path: string) => Promise<string | null>,
  ) {
    return (
      <HtmlView
        sandbox="web"
        basePath="/home/agent/index.html"
        resolveImage={resolveImage}
        {...props}
      />
    );
  }

  it("truncates the source before registering server previews and shows the truncation note", async () => {
    const mock = installPreviewMock();
    const calls: { html: string; id?: string }[] = [];
    mock.handle("desktop_html_preview", (args) => {
      calls.push({ html: String(args.html), id: args.id as string | undefined });
      return { id: `preview-${calls.length}`, url: `http://127.0.0.1:9999/${calls.length}/index.html` };
    });
    const source = `<p>${"a".repeat(MAX_HTML_PREVIEW_LENGTH - 4)}😀TAIL_MARKER</p>`;
    mounted = mountApp(previewElement({ source }), mock);
    await waitFor(() => calls.length === 1);
    expect(calls[0].id).toBeUndefined();
    expect(calls[0].html).not.toContain("TAIL_MARKER");
    expect(calls[0].html).not.toContain("😀");
    expect(calls[0].html).not.toContain("\uFFFD");
    expect(calls[0].html.length).toBeLessThan(MAX_HTML_PREVIEW_LENGTH + 1000);
    expect(document.querySelector(".html-view-note")?.textContent).toContain("500,000");
  });

  it("sanitizes server-mode HTML and rewrites root-relative assets before sending it", async () => {
    const mock = installPreviewMock();
    const calls: string[] = [];
    mock.handle("desktop_html_preview", (args) => {
      calls.push(String(args.html));
      return { id: "preview-1", url: "http://127.0.0.1:9999/preview-1/index.html" };
    });
    mounted = mountApp(
      previewElement({
        source: [
          '<base href="https://evil.example/">',
          '<meta http-equiv="refresh" content="0;url=https://evil.example">',
          '<meta http-equiv="Content-Security-Policy" content="default-src *">',
          '<link rel="stylesheet" href="/site.css">',
          '<script src="/app.js"></script>',
          '<style>.a { background: url("/bg.png"); }</style>',
          '<img src="/logo.png">',
        ].join(""),
      }),
      mock,
    );
    await waitFor(() => calls.length === 1);
    expect(calls[0]).not.toContain("<base");
    expect(calls[0]).not.toContain("http-equiv=\"refresh\"");
    expect(calls[0]).not.toContain("Content-Security-Policy");
    expect(calls[0]).toContain('href="site.css"');
    expect(calls[0]).toContain('src="app.js"');
    expect(calls[0]).toContain('src="logo.png"');
    expect(calls[0]).toContain('url("bg.png")');
    await waitFor(() => !!document.querySelector("iframe.html-preview-frame[src]"));
  });

  it("debounces edits after the first attempt, uses fresh preview ids, and closes active handles", async () => {
    const mock = installPreviewMock();
    const calls: number[] = [];
    const closed: string[] = [];
    mock.handle("desktop_html_preview", (args) => {
      calls.push(calls.length + 1);
      const id = `preview-${calls.length}`;
      expect(args.id).toBeUndefined();
      expect(String(args.html)).not.toContain("two");
      return { id, url: `http://127.0.0.1:9999/${id}/index.html` };
    });
    mock.handle("desktop_html_preview_close", ({ id }) => {
      closed.push(String(id));
    });
    mounted = mountApp(previewElement({ source: "<p>one</p>" }), mock);
    await waitFor(() => calls.length === 1);

    mounted.render(previewElement({ source: "<p>two</p>" }));
    await settle(60);
    expect(calls.length).toBe(1);
    mounted.render(previewElement({ source: "<p>three</p>" }));
    await waitFor(() => calls.length === 2);
    expect(calls.length).toBe(2);
    await waitFor(() => closed.includes("preview-1"));

    mounted.render(previewElement({ source: "" }));
    await waitFor(() => closed.includes("preview-2"));
    mounted.render(previewElement({ source: "<p>again</p>" }));
    await waitFor(() => calls.length === 3);
    mounted.unmount();
    mounted = undefined;
    await waitFor(() => closed.includes("preview-3"));
  });

  it("keeps debouncing subsequent edits after a null registration without a handle", async () => {
    const mock = installPreviewMock();
    let registrations = 0;
    mock.handle("desktop_html_preview", () => {
      registrations += 1;
      return null;
    });
    mounted = mountApp(previewElement({ source: "<p>one</p>" }), mock);
    await waitFor(() => registrations === 1);
    mounted.render(previewElement({ source: "<p>two</p>" }));
    await settle(60);
    expect(registrations).toBe(1);
    await waitFor(() => registrations === 2);
  });

  it("closes abandoned handles that resolve after being superseded or unmounted", async () => {
    const mock = installPreviewMock();
    const pending: ((value: { id: string; url: string } | null) => void)[] = [];
    const closed: string[] = [];
    mock.handle(
      "desktop_html_preview",
      () =>
        new Promise<{ id: string; url: string } | null>((resolve) => {
          pending.push(resolve);
        }),
    );
    mock.handle("desktop_html_preview_close", ({ id }) => {
      closed.push(String(id));
    });
    mounted = mountApp(previewElement({ source: "<p>one</p>" }), mock);
    await waitFor(() => pending.length === 1);
    mounted.render(previewElement({ source: "<p>two</p>" }));
    await waitFor(() => pending.length === 2);
    await act(async () =>
      pending[1]({ id: "h2", url: "http://127.0.0.1:9999/h2/index.html" }),
    );
    await waitFor(() => !!document.querySelector("iframe[src]"));

    await act(async () =>
      pending[0]({ id: "h1", url: "http://127.0.0.1:9999/h1/index.html" }),
    );
    await waitFor(() => closed.includes("h1"));
    expect(document.querySelector("iframe[src]")?.getAttribute("src")).toContain("/h2/");

    mounted.render(previewElement({ source: "<p>three</p>" }));
    await waitFor(() => pending.length === 3);
    mounted.unmount();
    mounted = undefined;
    await act(async () =>
      pending[2]({ id: "h3", url: "http://127.0.0.1:9999/h3/index.html" }),
    );
    await waitFor(() => closed.includes("h3"));
    expect(closed).toContain("h2");
  });

  it("releases the server handle while inactive and re-registers when active again", async () => {
    const mock = installPreviewMock();
    let registrations = 0;
    const closed: string[] = [];
    mock.handle("desktop_html_preview", () => {
      registrations += 1;
      return {
        id: `preview-${registrations}`,
        url: `http://127.0.0.1:9999/preview-${registrations}/index.html`,
      };
    });
    mock.handle("desktop_html_preview_close", ({ id }) => {
      closed.push(String(id));
    });
    mounted = mountApp(previewElement({ source: "<p>kept</p>" }), mock);
    await waitFor(() => !!document.querySelector("iframe[src]"));
    expect(registrations).toBe(1);
    expect(document.querySelector("iframe[src]")?.getAttribute("src")).toContain("preview-1");

    mounted.render(previewElement({ source: "<p>kept</p>", active: false }));
    await waitFor(() => closed.includes("preview-1"));
    expect(document.querySelector("iframe.html-preview-frame")).toBeNull();
    await settle(60);
    expect(registrations).toBe(1);

    mounted.render(previewElement({ source: "<p>kept</p>", active: true }));
    await waitFor(() => registrations === 2);
    await waitFor(() =>
      !!document.querySelector("iframe[src]")?.getAttribute("src")?.includes("preview-2"),
    );
    mounted.unmount();
    mounted = undefined;
    await waitFor(() => closed.includes("preview-2"));
  });

  it("closes a handle that resolves after the preview becomes inactive", async () => {
    const mock = installPreviewMock();
    const pending: ((value: { id: string; url: string } | null) => void)[] = [];
    const closed: string[] = [];
    mock.handle(
      "desktop_html_preview",
      () =>
        new Promise<{ id: string; url: string } | null>((resolve) => {
          pending.push(resolve);
        }),
    );
    mock.handle("desktop_html_preview_close", ({ id }) => {
      closed.push(String(id));
    });
    mounted = mountApp(previewElement({ source: "<p>one</p>" }), mock);
    await waitFor(() => pending.length === 1);
    mounted.render(previewElement({ source: "<p>one</p>", active: false }));
    await act(async () =>
      pending[0]({ id: "late", url: "http://127.0.0.1:9999/late/index.html" }),
    );
    await waitFor(() => closed.includes("late"));
    expect(document.querySelector("iframe[src]")).toBeNull();
  });

  it("closes the active handle on null and rejected registrations and falls back in browser mode", async () => {
    const mock = installPreviewMock();
    let mode: "handle" | "null" | "reject" = "handle";
    const closed: string[] = [];
    let handles = 0;
    mock.handle("desktop_html_preview", () => {
      if (mode === "null") return null;
      if (mode === "reject") throw new Error("preview unavailable");
      handles += 1;
      return {
        id: `preview-${handles}`,
        url: `http://127.0.0.1:9999/${handles}/index.html`,
      };
    });
    mock.handle("desktop_html_preview_close", ({ id }) => {
      closed.push(String(id));
    });
    mounted = mountApp(previewElement({ source: "<p>one</p>" }), mock);
    await waitFor(() => !!document.querySelector("iframe[src]"));

    mode = "null";
    mounted.render(previewElement({ source: "<p>two</p>" }));
    await waitFor(() => closed.includes("preview-1"));
    await waitFor(() => !!document.querySelector("iframe[srcdoc]"));

    mode = "handle";
    mounted.render(previewElement({ source: "<p>three</p>" }));
    await waitFor(() => !!document.querySelector("iframe[src]"));

    mode = "reject";
    mounted.render(previewElement({ source: "<p>four</p>" }));
    await waitFor(() => closed.includes("preview-2"));
    await waitFor(() => !!document.querySelector("iframe[srcdoc]"));
  });

  it("shows a preview-unavailable state with retry in a native shell instead of broken srcDoc fallback", async () => {
    const mock = installPreviewMock();
    const internals = (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ as Record<
      string,
      unknown
    >;
    const previousMarker = internals.__sandyBrowserMock;
    internals.__sandyBrowserMock = false;
    let attempts = 0;
    let fail = true;
    mock.handle("desktop_html_preview", () => {
      attempts += 1;
      if (fail) return null;
      return { id: "native-preview", url: "http://127.0.0.1:9999/native-preview/index.html" };
    });
    try {
      mounted = mountApp(previewElement({ source: "<p>native</p>" }), mock);
      await waitFor(() => !!document.querySelector(".html-unavailable"));
      expect(document.querySelector("iframe.html-preview-frame")).toBeNull();
      expect(document.querySelector(".html-unavailable")?.textContent).toContain(
        "Preview unavailable",
      );
      fail = false;
      await act(async () => {
        document
          .querySelector<HTMLButtonElement>(".html-unavailable button")!
          .dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      await waitFor(() => !!document.querySelector("iframe.html-preview-frame[src]"));
      expect(document.querySelector("iframe.html-preview-frame")?.getAttribute("src")).toContain(
        "native-preview",
      );
      expect(attempts).toBe(2);
    } finally {
      internals.__sandyBrowserMock = previousMarker;
    }
  });

  it("resolves root-relative fallback images under the file directory without following encoded paths", async () => {
    const mock = installPreviewMock();
    const requested: string[] = [];
    const resolveImage = async (path: string) => {
      requested.push(path);
      return path === "/home/agent/site/logo.svg" ? SAMPLE_SVG_DATA : null;
    };
    mounted = mountApp(
      <HtmlView
        source={'<img src="/logo.svg"><img src="%2Fetc/passwd"><img src="../secret.svg">'}
        basePath="/home/agent/site/index.html"
        resolveImage={resolveImage}
      />,
      mock,
    );
    await waitFor(() =>
      (document.querySelector("iframe")?.getAttribute("srcdoc") ?? "").includes(SAMPLE_SVG_DATA),
    );
    await settle(50);
    expect(requested).toEqual(["/home/agent/site/logo.svg"]);
  });

  it("ignores stale fallback image results across sandbox changes without clearing newer in-flight markers", async () => {
    const mock = installPreviewMock();
    mock.handle("desktop_html_preview", () => null);
    const pending: { path: string; resolve: (value: string | null) => void }[] = [];
    const resolveImage = (path: string) =>
      new Promise<string | null>((resolve) => {
        pending.push({ path, resolve });
      });
    mounted = mountApp(
      previewElement({ source: '<img src="./logo.svg">' }, resolveImage),
      mock,
    );
    await waitFor(() => pending.length === 1);
    expect(pending[0].path).toBe("/home/agent/logo.svg");

    mounted.render(
      previewElement({ source: '<img src="./logo.svg">', sandbox: "other" }, resolveImage),
    );
    await waitFor(() => pending.length === 2);
    expect(pending[1].path).toBe("/home/agent/logo.svg");

    await act(async () => pending[0].resolve(SAMPLE_PNG_DATA));
    await settle(60);
    expect(pending.length).toBe(2);
    expect(document.querySelector("iframe")?.getAttribute("srcdoc") ?? "").not.toContain(
      SAMPLE_PNG_DATA,
    );

    await act(async () => pending[1].resolve(SAMPLE_SVG_DATA));
    await waitFor(() =>
      (document.querySelector("iframe")?.getAttribute("srcdoc") ?? "").includes(SAMPLE_SVG_DATA),
    );
  });

  it("ignores stale fallback image results across basePath changes", async () => {
    const mock = installPreviewMock();
    const pending: { path: string; resolve: (value: string | null) => void }[] = [];
    const resolveImage = (path: string) =>
      new Promise<string | null>((resolve) => {
        pending.push({ path, resolve });
      });
    const renderWithBase = (basePath: string) =>
      mountApp(
        <HtmlView
          source={'<img src="./logo.svg">'}
          basePath={basePath}
          resolveImage={resolveImage}
        />,
        mock,
      );
    mounted = renderWithBase("/home/agent/a/index.html");
    await waitFor(() => pending.length === 1);
    expect(pending[0].path).toBe("/home/agent/a/logo.svg");

    mounted.render(
      <HtmlView
        source={'<img src="./logo.svg">'}
        basePath="/home/agent/b/index.html"
        resolveImage={resolveImage}
      />,
    );
    await waitFor(() => pending.length === 2);
    expect(pending[1].path).toBe("/home/agent/b/logo.svg");

    await act(async () => pending[0].resolve(SAMPLE_PNG_DATA));
    await settle(60);
    expect(document.querySelector("iframe")?.getAttribute("srcdoc") ?? "").not.toContain(
      SAMPLE_PNG_DATA,
    );

    await act(async () => pending[1].resolve(SAMPLE_SVG_DATA));
    await waitFor(() =>
      (document.querySelector("iframe")?.getAttribute("srcdoc") ?? "").includes(SAMPLE_SVG_DATA),
    );
  });
});
