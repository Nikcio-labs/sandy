import { describe, expect, it, vi } from "vite-plus/test";
import {
  findMarkdownAnchorTarget,
  handleMarkdownLinkClick,
  isMarkdownPath,
  MAX_MARKDOWN_LENGTH,
  parseMarkdownDocument,
  renderMarkdown,
  resolveSandboxPath,
  slugifyHeading,
  toggleMarkdownTask,
} from "../common/lib/markdown";
import { installTauri } from "./mount";

function documentHtml(
  source: string,
  options: Parameters<typeof parseMarkdownDocument>[1] = { basePath: "/home/agent/README.md" },
): string {
  const parsed = parseMarkdownDocument(source, options);
  expect(parsed.fallbackText).toBeUndefined();
  return parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("\n");
}

function bodyOf(html: string): HTMLElement {
  return new DOMParser().parseFromString(html, "text/html").body;
}

describe("markdown parsing and rendering", () => {
  it("handles path detection, heading slugs, and sandbox path resolution", () => {
    expect(isMarkdownPath("/a/README.md")).toBe(true);
    expect(isMarkdownPath("/a/doc.MARKDOWN")).toBe(true);
    expect(isMarkdownPath("/a/app.ts")).toBe(false);
    expect(slugifyHeading("Hello, Café & World!")).toBe("hello-café-world");
    expect(slugifyHeading("!!!")).toBe("section");
    expect(resolveSandboxPath("/home/agent/docs/guide.md", "../README.md#intro")).toBe(
      "/home/agent/README.md",
    );
    expect(resolveSandboxPath("/home/agent/docs/guide.md", "/etc/hosts?v=1")).toBe("/etc/hosts");
  });

  it("renders GFM tables, aligned columns, headings with Unicode ids, details, and footnotes with backlinks", () => {
    const source = [
      "# Café",
      "",
      "# Café",
      "",
      "Intro[^é] and again[^é].",
      "",
      "| A | B | C |",
      "| :--- | :---: | ---: |",
      "| 1 | 2 | 3 |",
      "",
      "<details>",
      "<summary>More</summary>",
      "**bold** inside",
      "</details>",
      "",
      "> <details><summary>Inline</summary> **quoted**</details>",
      "",
      "- <details>",
      "  <summary>Listed</summary>",
      "  **deep**",
      "  </details>",
      "",
      "[^é]: Footnote with [ref][r] and <img src=\"./icon.png\" alt=\"Icon\">.",
      "",
      "[r]: https://example.com/ref",
    ].join("\n");
    const resolved = new Map<string, string | null>([
      ["/home/agent/icon.png", "data:image/png;base64,iVBORw0KGgo="],
    ]);
    const body = bodyOf(
      documentHtml(source, { basePath: "/home/agent/README.md", resolvedImages: resolved }),
    );
    const headings = [...body.querySelectorAll("h1")];
    expect(headings.map((h) => h.id)).toEqual(["md-h-café", "md-h-café-1"]);
    expect(body.querySelector("th.md-align-left")?.textContent).toBe("A");
    expect(body.querySelector("th.md-align-center")?.textContent).toBe("B");
    expect(body.querySelector("th.md-align-right")?.textContent).toBe("C");
    expect([...body.querySelectorAll("details strong")].map((n) => n.textContent)).toEqual([
      "bold",
      "quoted",
      "deep",
    ]);
    const refs = [...body.querySelectorAll<HTMLAnchorElement>(".md-fnref a")];
    expect(refs.map((a) => a.id)).toEqual(["md-fnref-é", "md-fnref-é-1"]);
    expect(refs.map((a) => a.getAttribute("href"))).toEqual(["#md-fn-é", "#md-fn-é"]);
    const fnLi = body.querySelector(".md-footnotes li#md-fn-é")!;
    expect(fnLi.querySelector("a[href='https://example.com/ref']")?.textContent).toBe("ref");
    expect(fnLi.querySelector("img")?.getAttribute("src")).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect([...fnLi.querySelectorAll(".md-fn-back")].map((a) => a.getAttribute("href"))).toEqual([
      "#md-fnref-é",
      "#md-fnref-é-1",
    ]);
  });

  it("keeps footnote markup out of image alt text, inline code, fenced code, escaped refs, and raw HTML blocks", () => {
    const source = [
      "![Photo [^note]](https://example.com/pic.png)",
      "",
      "![Blocked [^note]](http://example.com/pic.png)",
      "",
      "Use ``a`b [^note]`` and \\[^note].",
      "",
      "> ```",
      "> [^note]",
      "> ```",
      "",
      "<pre>",
      "[^raw]: not a definition",
      "</pre>",
      "",
      "[^note]: Unused definition",
    ].join("\n");
    const body = bodyOf(documentHtml(source));
    expect(body.querySelector("img")?.getAttribute("alt")).toBe("Photo [^note]");
    expect(body.querySelector(".md-img-fallback")?.textContent).toBe("Image blocked: Blocked [^note]");
    expect(body.querySelector(".md-footnotes")).toBeNull();
    expect(body.querySelector("code")?.textContent).toContain("[^note]");
    expect(body.textContent).toContain("[^raw]: not a definition");
  });

  it("does not split literal </summary> in prose or indented code blocks", () => {
    const prose = bodyOf(documentHtml("Mention </summary> inline and `</summary>` in code."));
    expect(prose.querySelectorAll("p")).toHaveLength(1);
    const indented = bodyOf(
      documentHtml("    <details>\n    <summary>x</summary>\n    body\n    </details>"),
    );
    expect(indented.querySelector("details")).toBeNull();
    expect(indented.querySelector("pre code")?.textContent).toBe(
      "<details>\n<summary>x</summary>\nbody\n</details>",
    );
  });

  it("extracts top-level and nested mermaid fences while preserving ordered list numbering and reference links", () => {
    const source = [
      "Before [link][id].",
      "",
      "1. First",
      "",
      "   ```mermaid",
      "   graph LR",
      "     A --> B",
      "   ```",
      "",
      "2. Second",
      "",
      "> ```mermaid",
      "> sequenceDiagram",
      ">   A->>B: hi",
      "> ```",
      "",
      "After [link][id].",
      "",
      "[id]: https://example.com/ok",
    ].join("\n");
    const parsed = parseMarkdownDocument(source, { basePath: "/home/agent/README.md" });
    const mermaids = parsed.segments.filter((s) => s.kind === "mermaid");
    expect(mermaids).toHaveLength(2);
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("\n");
    const body = bodyOf(html);
    expect(body.querySelectorAll('a[href="https://example.com/ok"]')).toHaveLength(2);
    expect(body.querySelector("ol[start='2']")).not.toBeNull();
  });

  it("toggles real tasks while skipping fenced, blockquoted-fenced, indented, HTML-block, and footnote tasks", () => {
    const source = [
      "```md",
      "- [ ] in fence",
      "```",
      "",
      "> ```",
      "> - [ ] in quoted fence",
      "> ```",
      "",
      "    - [ ] in indented code",
      "",
      "<pre>",
      "- [ ] in pre",
      "</pre>",
      "",
      "[^fn]: footnote",
      "    - [ ] in footnote continuation",
      "",
      "- [ ] first",
      "> 1. [x] second",
    ].join("\r\n");
    const toggledFirst = toggleMarkdownTask(source, 0);
    expect(toggledFirst).toContain("\r\n- [x] first\r\n");
    expect(toggledFirst).toContain("- [ ] in fence");
    expect(toggledFirst).toContain("- [ ] in quoted fence");
    expect(toggledFirst).toContain("- [ ] in indented code");
    expect(toggledFirst).toContain("- [ ] in pre");
    expect(toggledFirst).toContain("- [ ] in footnote continuation");
    const toggledSecond = toggleMarkdownTask(toggledFirst, 1);
    expect(toggledSecond).toContain("> 1. [ ] second");
  });

  it("enforces depth limits, surrogate-safe truncation, and linear-time footnote scanning", () => {
    const deepBlock = ">".repeat(60) + " x";
    const deepInline = "*".repeat(100) + "x" + "*".repeat(100);
    expect(parseMarkdownDocument(deepBlock).fallbackText).toBe(deepBlock);
    expect(parseMarkdownDocument(deepInline).fallbackText).toBe(deepInline);
    expect(renderMarkdown(deepBlock).kind).toBe("text");

    const surrogate = "a".repeat(MAX_MARKDOWN_LENGTH - 1) + "\uD83D\uDE00";
    const parsed = parseMarkdownDocument(surrogate);
    expect(parsed.truncated).toBe(true);
    expect(parsed.fallbackText).toBeUndefined();

    const started = performance.now();
    const many = parseMarkdownDocument(`[^a]: note\n\n${"[^".repeat(60_000)}`);
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(many.fallbackText).toBeUndefined();
  });
});

describe("markdown security, images, and link handling", () => {
  it("strips unsafe HTML, active content, inline styles, and forged or entity-encoded task/id markers", () => {
    const hostile = [
      "<script>alert(1)</script>",
      '<svg onload="alert(1)"><script>alert(1)</script></svg>',
      '<iframe src="https://evil.example"></iframe>',
      '<form><input type="password"><button>Go</button></form>',
      "<style>body{display:none}</style>",
      '<p style="color:red" onclick="alert(1)" data-x="1" aria-label="spoof" class="evil md-check">text</p>',
      '<span id="md-task-0" data-md-task="1" class="md-check md-checked">fake1</span>',
      '<span id="md-task-1" data-md-task="&#49;" class="md-check md-checked">fake2</span>',
      '<h1 id="md-h-spoof" data-md-id="n1-fake">Spoof</h1>',
      '<div open tabindex="5">bad attrs</div>',
      '<a href="javascript:alert(1)">js</a>',
      "",
      "- [ ] real task",
    ].join("\n");
    const body = bodyOf(
      documentHtml(hostile, { basePath: "/home/agent/README.md", interactiveTasks: true }),
    );
    for (const tag of ["script", "svg", "iframe", "form", "input", "button", "style"]) {
      expect(body.querySelector(tag)).toBeNull();
    }
    expect(body.querySelector("[style], [onclick], [data-x], [data-md-task], [data-md-id]")).toBeNull();
    expect(body.querySelector(".evil")).toBeNull();
    expect(body.querySelector("#md-h-spoof")).toBeNull();
    expect(body.querySelector("div[open], div[tabindex]")).toBeNull();
    const checkboxes = [...body.querySelectorAll('[role="checkbox"]')];
    expect(checkboxes).toHaveLength(1);
    expect(checkboxes[0].id).toBe("md-task-0");
    expect(checkboxes[0].getAttribute("aria-checked")).toBe("false");
    expect(body.querySelectorAll(".md-check")).toHaveLength(1);
  });

  it("enforces no-referrer and lazy loading on https images, resolves local images, and blocks http images", () => {
    const source = [
      "![Remote](https://example.com/a.png)",
      '<img src="https://example.com/raw.png" alt="Raw">',
      "![Http](http://example.com/bad.png)",
      '<img src="http://example.com/raw-bad.png" alt="RawBad">',
      "![Data](data:image/png;base64,iVBORw0KGgo=)",
      "![Local](./pic.png)",
      "![Root](/logo.svg)",
      "![Missing](./missing.png)",
    ].join("\n\n");
    const resolved = new Map<string, string | null>([
      ["/home/agent/pic.png", "data:image/png;base64,AAAA"],
      ["/home/agent/missing.png", null],
    ]);
    const parsed = parseMarkdownDocument(source, {
      basePath: "/home/agent/README.md",
      resolvedImages: resolved,
    });
    expect(parsed.imagePaths).toEqual(["/home/agent/pic.png", "/logo.svg", "/home/agent/missing.png"]);
    expect(parsed.imageFallbackPaths).toEqual(["/logo.svg"]);
    const body = bodyOf(parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("\n"));
    for (const alt of ["Remote", "Raw"]) {
      const img = body.querySelector<HTMLImageElement>(`img[alt="${alt}"]`)!;
      expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
      expect(img.getAttribute("loading")).toBe("lazy");
    }
    expect(body.querySelector('img[alt="Http"], img[alt="RawBad"]')).toBeNull();
    const dataImg = body.querySelector<HTMLImageElement>('img[alt="Data"]')!;
    expect(dataImg.hasAttribute("referrerpolicy")).toBe(false);
    expect(body.querySelector<HTMLImageElement>('img[alt="Local"]')?.getAttribute("src")).toBe(
      "data:image/png;base64,AAAA",
    );
    const fallbacks = [...body.querySelectorAll(".md-img-fallback")].map((n) => n.textContent);
    expect(fallbacks).toContain("Image blocked: Http");
    expect(fallbacks).toContain("Loading image: Root");
    expect(fallbacks).toContain("Image unavailable: Missing");
  });

  it("intercepts clicks for anchors, relative sandbox files, external http(s), and keeps inert schemes blocked", async () => {
    const mock = installTauri();
    const opened: string[] = [];
    mock.handle("plugin:opener|open_url", ({ url }) => {
      opened.push(String(url));
    });
    const container = document.createElement("div");
    container.innerHTML = [
      '<h2 id="md-h-café">Café</h2>',
      '<h2 id="md-h-section">Section</h2>',
      '<a id="a-frag" href="#caf%C3%A9">frag</a>',
      '<a id="a-empty" href="#">empty</a>',
      '<a id="a-punct" href="#!!!">punct</a>',
      '<a id="a-rel" href="./guide.md?v=1#usage%20tips">rel</a>',
      '<a id="a-qonly" href="?only=1">qonly</a>',
      '<a id="a-ext" href="https://example.com/docs">ext</a>',
      '<a id="a-ftp" href="ftp://example.com/file">ftp</a>',
      '<a id="a-mail" href="  mailto:a@example.com">mail</a>',
      '<a id="a-proto" href="  //evil.example/x">proto</a>',
    ].join("");
    document.body.append(container);

    const scrolled: string[] = [];
    const files: { path: string; anchor?: string }[] = [];
    const spy = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(function (
      this: HTMLElement,
    ) {
      scrolled.push(this.id);
    });
    try {
      expect(findMarkdownAnchorTarget(container, "café")?.id).toBe("md-h-café");
      expect(findMarkdownAnchorTarget(container, "!!!")).toBeNull();
      for (const id of ["a-frag", "a-empty", "a-punct", "a-rel", "a-qonly", "a-ext", "a-ftp", "a-mail", "a-proto"]) {
        let prevented = false;
        handleMarkdownLinkClick(
          {
            target: container.querySelector(`#${id}`)!,
            preventDefault: () => {
              prevented = true;
            },
          } as unknown as Parameters<typeof handleMarkdownLinkClick>[0],
          {
            container,
            basePath: "/home/agent/README.md",
            onOpenFile: (path, anchor) => files.push({ path, anchor }),
          },
        );
        expect(prevented).toBe(true);
      }
      await new Promise((r) => setTimeout(r, 0));
      expect(scrolled).toEqual(["md-h-café"]);
      expect(files).toEqual([{ path: "/home/agent/guide.md", anchor: "usage tips" }]);
      expect(opened).toEqual(["https://example.com/docs"]);
    } finally {
      spy.mockRestore();
      container.remove();
    }
  });
});
