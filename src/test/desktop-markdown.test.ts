import { describe, expect, it, vi } from "vite-plus/test";
import { Lexer } from "marked";
import {
  MAX_MARKDOWN_LENGTH,
  handleMarkdownLinkClick,
  isMarkdownPath,
  parseMarkdownDocument,
  renderMarkdown,
  resolveSandboxPath,
  slugifyHeading,
  toggleMarkdownTask,
} from "../common/lib/markdown";

function documentHtml(source: string, options?: Parameters<typeof parseMarkdownDocument>[1]): string {
  return parseMarkdownDocument(source, options)
    .segments.map((segment) => (segment.kind === "html" ? segment.html : ""))
    .join("");
}

function mountHtml(html: string): HTMLDivElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

function taskMarkers(source: string): boolean[] {
  const root = mountHtml(documentHtml(source, { interactiveTasks: true }));
  try {
    return [...root.querySelectorAll<HTMLElement>(".md-check")].map((node) =>
      node.classList.contains("md-checked"),
    );
  } finally {
    root.remove();
  }
}

describe("markdown regressions", () => {
  it("regression: unicode heading and footnote ids are stripped, breaking anchors", () => {
    const source = "# Café\n\nSee note[^café].\n\n[^café]: Résumé\n";
    const root = mountHtml(documentHtml(source));
    try {
      const heading = root.querySelector("h1")!;
      expect(heading.textContent).toBe("Café");
      expect(heading.id).toBe(`md-h-${slugifyHeading("Café")}`);
      const footnote = root.querySelector<HTMLElement>(".md-footnotes li")!;
      expect(footnote.id).toBe(`md-fn-${slugifyHeading("café")}`);
      const ref = root.querySelector<HTMLAnchorElement>(".md-fnref a")!;
      expect(ref.id).toBe(`md-fnref-${slugifyHeading("café")}`);
    } finally {
      root.remove();
    }
  });

  it("regression: footnote reference inside multi-backtick inline code is substituted", () => {
    const source = "[^1]: Note\n\nUse ``a ` [^1] b`` here.";
    const root = mountHtml(documentHtml(source));
    try {
      const code = root.querySelector("code")!;
      expect(code.textContent).toBe("a ` [^1] b");
      expect(root.querySelector(".md-footnotes")).toBeNull();
    } finally {
      root.remove();
    }
  });

  it("regression: a literal </summary> in prose splits the paragraph", () => {
    const source = "The closing tag is </summary>\nand this continues the sentence.";
    const root = mountHtml(documentHtml(source));
    try {
      const paragraphs = [...root.querySelectorAll("p")];
      expect(paragraphs).toHaveLength(1);
      expect(paragraphs[0].textContent).toContain("and this continues the sentence.");
    } finally {
      root.remove();
    }
  });

  it("regression: a literal </summary> inside inline code is rewritten with blank lines", () => {
    const source = "Use `<details><summary>x</summary>` here.";
    const root = mountHtml(documentHtml(source));
    try {
      expect(root.querySelector("code")?.textContent).toBe("<details><summary>x</summary>");
    } finally {
      root.remove();
    }
  });

  it("regression: footnote definition syntax inside a raw HTML pre block is removed", () => {
    const source = "<pre>\n[^1]: not a definition\n</pre>\n";
    const root = mountHtml(documentHtml(source));
    try {
      expect(root.querySelector("pre")?.textContent).toContain("[^1]: not a definition");
    } finally {
      root.remove();
    }
  });

  it("regression: toggleMarkdownTask targets task-looking text inside a blockquoted code fence", () => {
    const source = "> ```\n> - [ ] in code\n> ```\n\n- [ ] real\n";
    expect(taskMarkers(source)).toEqual([false]);
    expect(toggleMarkdownTask(source, 0)).toBe(
      "> ```\n> - [ ] in code\n> ```\n\n- [x] real\n",
    );
  });

  it("regression: toggleMarkdownTask toggles a task-looking line in an indented code block", () => {
    const source = "    - [ ] indented code\n- [ ] real\n";
    expect(taskMarkers(source)).toEqual([false]);
    expect(toggleMarkdownTask(source, 0)).toBe("    - [ ] indented code\n- [x] real\n");
  });

  it("regression: toggleMarkdownTask toggles a task-looking line inside a raw HTML block", () => {
    const source = "<pre>\n- [ ] in pre\n</pre>\n\n- [ ] real\n";
    expect(taskMarkers(source)).toEqual([false]);
    expect(toggleMarkdownTask(source, 0)).toBe("<pre>\n- [ ] in pre\n</pre>\n\n- [x] real\n");
  });

  it("regression: toggleMarkdownTask toggles a task-looking footnote continuation line", () => {
    const source = "[^1]: note\n  - [ ] continuation\n\n- [ ] real\n\n[^1]\n";
    expect(taskMarkers(source)).toEqual([false]);
    expect(toggleMarkdownTask(source, 0)).toBe(
      "[^1]: note\n  - [ ] continuation\n\n- [x] real\n\n[^1]\n",
    );
  });

  it("regression: reference links inside footnote definitions are not resolved", () => {
    const source = "[^1]: See [docs][d].\n\n[d]: https://example.com/docs\n\nText[^1]\n";
    const root = mountHtml(documentHtml(source));
    try {
      const link = root.querySelector<HTMLAnchorElement>(
        ".md-footnotes a:not(.md-fn-back)",
      );
      expect(link?.getAttribute("href")).toBe("https://example.com/docs");
    } finally {
      root.remove();
    }
  });

  it("regression: markdown after a closing details tag without a blank line is swallowed", () => {
    const source = "<details>\n<summary>More</summary>\ninside\n</details>\n# After\n";
    const root = mountHtml(documentHtml(source));
    try {
      expect(root.querySelector("h1")?.textContent).toBe("After");
    } finally {
      root.remove();
    }
  });

  it("regression: raw HTML https images survive without referrerpolicy=no-referrer or loading=lazy", () => {
    const source = '<img src="https://example.com/pic.png" alt="pic">';
    const root = mountHtml(documentHtml(source));
    try {
      const image = root.querySelector("img")!;
      expect(image.getAttribute("referrerpolicy")).toBe("no-referrer");
      expect(image.getAttribute("loading")).toBe("lazy");
    } finally {
      root.remove();
    }
  });

  it("regression: non-http schemes such as ftp are treated as sandbox file links", async () => {
    const root = mountHtml(
      '<a href="ftp://example.com/archive.txt">ftp</a><a href="http:/broken.example">broken</a>',
    );
    try {
      const calls: string[] = [];
      let prevented = 0;
      root.addEventListener("click", (event) => {
        handleMarkdownLinkClick(
          event as unknown as Parameters<typeof handleMarkdownLinkClick>[0],
          { basePath: "/home/agent/docs/README.md", onOpenFile: (path) => calls.push(path) },
        );
        if (event.defaultPrevented) prevented += 1;
      });
      for (const anchor of root.querySelectorAll("a")) {
        anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      }
      await Promise.resolve();
      expect(prevented).toBe(2);
      expect(calls).toEqual([]);
    } finally {
      root.remove();
    }
  });

  it("regression: partial heading slug matches scroll to an unrelated heading", () => {
    const root = mountHtml('<h2 id="md-h-foo-1">Foo 1</h2><a href="#foo">jump</a>');
    try {
      document.body.append(root);
      const target = root.querySelector<HTMLElement>("#md-h-foo-1")!;
      const spy = vi.fn();
      target.scrollIntoView = spy;
      root.addEventListener("click", (event) => {
        handleMarkdownLinkClick(
          event as unknown as Parameters<typeof handleMarkdownLinkClick>[0],
          { container: root },
        );
      });
      root.querySelector("a")!.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
      expect(spy).not.toHaveBeenCalled();
    } finally {
      root.remove();
    }
  });

  it("regression: task toggling ignores CR-only line endings", () => {
    const source = "- [ ] one\r- [ ] two";
    expect(taskMarkers(source)).toEqual([false, false]);
    expect(toggleMarkdownTask(source, 1)).toBe("- [ ] one\r- [x] two");
  });

  it("regression: footnote refs inside blockquoted code fences are substituted", () => {
    const source = "> ```\n> [^1]\n> ```\n\n[^1]: note\n";
    const root = mountHtml(documentHtml(source));
    try {
      const code = root.querySelector("blockquote code")!;
      expect(code.textContent).toBe("[^1]");
      expect(root.querySelector(".md-footnotes")).toBeNull();
    } finally {
      root.remove();
    }
  });

  it("regression: escaped footnote references are still substituted", () => {
    const source = "Literal \\[^1] here.\n\n[^1]: note\n";
    const root = mountHtml(documentHtml(source));
    try {
      expect(root.querySelector("p")?.textContent).toBe("Literal [^1] here.");
      expect(root.querySelector(".md-footnotes")).toBeNull();
    } finally {
      root.remove();
    }
  });

  it("regression: footnote definitions inside blockquotes are not recognized", () => {
    const source = "> [^1]: quoted note\n>\n> See[^1]\n";
    const root = mountHtml(documentHtml(source));
    try {
      expect(root.querySelector(".md-footnotes li")?.textContent ?? "").toContain("quoted note");
      expect(root.querySelector(".md-fnref a")?.textContent ?? "").toBe("[1]");
    } finally {
      root.remove();
    }
  });

  it("regression: mixed line endings are normalized when toggling a task", () => {
    const source = "- [ ] a\n- [ ] b\r\n";
    expect(toggleMarkdownTask(source, 0)).toBe("- [x] a\n- [ ] b\r\n");
  });

  it("regression: maxLength slicing splits UTF-16 surrogate pairs", () => {
    const source = "abc😀def";
    const doc = parseMarkdownDocument(source, { maxLength: 4 });
    const html = doc.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    expect(html).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    const rendered = renderMarkdown(source, 4);
    if (rendered.kind === "html") {
      expect(rendered.html).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    } else {
      expect(rendered.text).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    }
  });

  it("regression: an unclosed 4-space indented fence hides later real tasks", () => {
    const source = "    ```\n\n- [ ] real\n";
    expect(taskMarkers(source)).toEqual([false]);
    expect(toggleMarkdownTask(source, 0)).toBe("    ```\n\n- [x] real\n");
  });

  it("scans many unterminated footnote markers in linear time", () => {
    const source = `[^a]: note\n\n${"[^".repeat(60_000)}`;
    const started = performance.now();
    const parsed = parseMarkdownDocument(source);
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(parsed.fallbackText).toBeUndefined();
  });

  it("aligns tasks in loose nested lists, blockquotes, and over-indented list content", () => {
    const loose = "- [ ] parent\n\n    - [ ] child\n\n- [ ] sibling\n";
    expect(taskMarkers(loose)).toEqual([false, false, false]);
    expect(toggleMarkdownTask(loose, 1)).toBe(
      "- [ ] parent\n\n    - [x] child\n\n- [ ] sibling\n",
    );
    const simple = "- item\n\n    - [ ] child\n";
    expect(toggleMarkdownTask(simple, 0)).toBe("- item\n\n    - [x] child\n");
    const fake = "- item\n      - [ ] fake\n- [ ] real\n";
    expect(taskMarkers(fake)).toEqual([false]);
    expect(toggleMarkdownTask(fake, 0)).toBe("- item\n      - [ ] fake\n- [x] real\n");
    const quoted = "> - [ ] parent\n>\n>     - [ ] child\n>\n> - [ ] sibling\n";
    expect(taskMarkers(quoted)).toEqual([false, false, false]);
    expect(toggleMarkdownTask(quoted, 1)).toBe(
      "> - [ ] parent\n>\n>     - [x] child\n>\n> - [ ] sibling\n",
    );
  });
});

describe("markdown fuzz audit regressions", () => {
  it("aligns task line matching with marked for trailing, digit, and whitespace cases", () => {
    const source = [
      "- [ ]",
      "1234567890. [ ] too many digits",
      "-\u00a0[ ] nbsp after marker",
      "- [ ]\u00a0nbsp after box",
      "- [ ]\u000cformfeed after box",
      "1. [ ] real",
    ].join("\n");
    expect(taskMarkers(source)).toEqual([false]);
    const toggled = toggleMarkdownTask(source, 0);
    expect(toggled).toContain("1. [x] real");
    expect(toggled).not.toContain("- [x]");
    expect(toggleMarkdownTask(source, 1)).toBe(source);
    expect(taskMarkers(toggled)).toEqual([true]);
  });

  it("handles tab whitespace after a blockquote marker for task lines", () => {
    const source = ">\t- [ ] quoted\n";
    expect(taskMarkers(source)).toEqual([false]);
    expect(toggleMarkdownTask(source, 0)).toBe(">\t- [x] quoted\n");
    expect(taskMarkers("> \t- [ ] code\n")).toEqual([]);
  });

  it("derives heading ids from rendered text and resolves matching fragments", () => {
    const source = [
      "# [Foo](https://example.com)",
      "",
      "# A &amp; B",
      "",
      "# <https://example.com/path>",
    ].join("\n");
    const root = mountHtml(documentHtml(source));
    try {
      const headings = [...root.querySelectorAll("h1")];
      expect(headings.map((heading) => heading.id)).toEqual([
        "md-h-foo",
        "md-h-a-b",
        `md-h-${slugifyHeading("https://example.com/path")}`,
      ]);
      const anchor = document.createElement("a");
      anchor.setAttribute("href", "#a-b");
      anchor.textContent = "go";
      root.append(anchor);
      const spy = vi.fn();
      headings[1].scrollIntoView = spy;
      root.addEventListener("click", (event) =>
        handleMarkdownLinkClick(
          event as unknown as Parameters<typeof handleMarkdownLinkClick>[0],
          { container: root },
        ),
      );
      anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      root.remove();
    }
  });

  it("keeps heading and repeated footnote ids globally unique with backlinks per reference", () => {
    const headings = mountHtml(documentHtml("# Foo\n\n# Foo\n\n# Foo 1\n"));
    try {
      expect([...headings.querySelectorAll("h1")].map((heading) => heading.id)).toEqual([
        "md-h-foo",
        "md-h-foo-1",
        "md-h-foo-1-1",
      ]);
    } finally {
      headings.remove();
    }
    const source = "One[^n] two[^n] three[^n].\n\n[^n]: Note\n";
    const root = mountHtml(documentHtml(source));
    try {
      const refs = [...root.querySelectorAll<HTMLAnchorElement>(".md-fnref a")];
      expect(refs.map((ref) => ref.textContent)).toEqual(["[1]", "[1]", "[1]"]);
      const ids = [...root.querySelectorAll("[id]")].map((node) => node.id);
      expect(new Set(ids).size).toBe(ids.length);
      const backs = [...root.querySelectorAll<HTMLAnchorElement>(".md-fn-back")];
      expect(backs).toHaveLength(3);
      expect(new Set(backs.map((back) => back.getAttribute("href")))).toEqual(
        new Set(refs.map((ref) => `#${ref.id}`)),
      );
    } finally {
      root.remove();
    }
  });

  it("keeps image alt and fallback labels clean when alt text contains a footnote marker", () => {
    const imageSource = (href: string) => `![alt [^1]](${href})\n\n[^1]: note\n`;
    const checkClean = (
      source: string,
      options: Parameters<typeof parseMarkdownDocument>[1],
      verify: (root: HTMLDivElement) => void,
    ) => {
      const parsed = parseMarkdownDocument(source, options);
      const html = parsed.segments
        .map((segment) => (segment.kind === "html" ? segment.html : ""))
        .join("");
      expect(html).not.toContain("data-md-id");
      expect(html).not.toContain("<sup");
      const root = mountHtml(html);
      try {
        verify(root);
      } finally {
        root.remove();
      }
    };

    checkClean(imageSource("./pic.png"), undefined, (root) => {
      expect(root.querySelector(".md-img-fallback")?.textContent).toBe("alt [^1]");
    });
    checkClean(
      imageSource("./pic.png"),
      { basePath: "/home/agent/docs/README.md" },
      (root) => {
        expect(root.querySelector(".md-img-fallback")?.textContent).toBe(
          "Loading image: alt [^1]",
        );
      },
    );
    checkClean(
      imageSource("./pic.png"),
      {
        basePath: "/home/agent/docs/README.md",
        resolvedImages: new Map([["/home/agent/docs/pic.png", "data:image/png;base64,AAAA"]]),
      },
      (root) => {
        const image = root.querySelector<HTMLImageElement>("img")!;
        expect(image.getAttribute("alt")).toBe("alt [^1]");
        expect(image.getAttribute("src")).toBe("data:image/png;base64,AAAA");
      },
    );
    checkClean(
      imageSource("./pic.png"),
      {
        basePath: "/home/agent/docs/README.md",
        resolvedImages: new Map([["/home/agent/docs/pic.png", null]]),
      },
      (root) => {
        expect(root.querySelector(".md-img-fallback")?.textContent).toBe(
          "Image unavailable: alt [^1]",
        );
      },
    );
    checkClean(imageSource("javascript:alert(1)"), undefined, (root) => {
      expect(root.querySelector(".md-img-fallback")?.textContent).toBe(
        "Image blocked: alt [^1]",
      );
    });
    checkClean(imageSource("http://example.com/pic.png"), undefined, (root) => {
      expect(root.querySelector(".md-img-fallback")?.textContent).toBe(
        "Image blocked: alt [^1]",
      );
    });
    checkClean(imageSource("https://example.com/pic.png"), undefined, (root) => {
      const image = root.querySelector<HTMLImageElement>("img")!;
      expect(image.getAttribute("alt")).toBe("alt [^1]");
      expect(image.getAttribute("referrerpolicy")).toBe("no-referrer");
      expect(image.getAttribute("loading")).toBe("lazy");
    });

    const mixedSource = "![alt [^1]](./pic.png) Outside[^1].\n\n[^1]: note\n";
    const parsedMixed = parseMarkdownDocument(mixedSource, {
      basePath: "/home/agent/docs/README.md",
      resolvedImages: new Map([["/home/agent/docs/pic.png", "data:image/png;base64,AAAA"]]),
    });
    const mixedHtml = parsedMixed.segments
      .map((segment) => (segment.kind === "html" ? segment.html : ""))
      .join("");
    expect(mixedHtml).not.toContain("data-md-id");
    const mixedRoot = mountHtml(mixedHtml);
    try {
      expect(mixedRoot.querySelector<HTMLImageElement>("img")?.getAttribute("alt")).toBe(
        "alt [^1]",
      );
      const ref = mixedRoot.querySelector<HTMLAnchorElement>(".md-fnref a")!;
      expect(ref.textContent).toBe("[1]");
      const back = mixedRoot.querySelector<HTMLAnchorElement>(".md-fn-back")!;
      expect(back.getAttribute("href")).toBe(`#${ref.id}`);
      expect(mixedRoot.querySelector(".md-footnotes li")?.textContent).toContain("note");
    } finally {
      mixedRoot.remove();
    }
  });

  it("does not substitute footnote references inside link destinations or raw HTML tags", () => {
    const source = [
      'See[^1] [link](https://example.com/[^1]) <span title="[^1]">raw[^1]</span> and [ref][d].',
      "",
      "[d]: https://example.com/[^1]",
      "",
      "[^1]: note",
    ].join("\n");
    const root = mountHtml(documentHtml(source));
    try {
      expect(root.querySelectorAll(".md-fnref")).toHaveLength(2);
      const links = [...root.querySelectorAll<HTMLAnchorElement>('p a[href*="example.com"]')];
      expect(links).toHaveLength(2);
      for (const link of links) {
        const href = link.getAttribute("href") ?? "";
        expect(decodeURIComponent(href)).toContain("[^1]");
        expect(href).not.toContain("md-fn");
        expect(link.querySelector(".md-fnref")).toBeNull();
      }
      const span = root.querySelector<HTMLElement>("p span[title]")!;
      expect(span.getAttribute("title")).toBe("[^1]");
      expect(span.querySelector(".md-fnref")).not.toBeNull();
    } finally {
      root.remove();
    }
  });

  it("preprocesses details nested in blockquotes and lists", () => {
    const quoted = "> <details>\n> <summary>More</summary>\n> **inside**\n> </details>\n";
    const quotedInline = "> <details><summary>Inline</summary> **bold**</details>\n";
    const listed = "- <details>\n  <summary>Listed</summary>\n  **deep**\n  </details>\n";
    const quoteRoot = mountHtml(documentHtml(quoted));
    const inlineRoot = mountHtml(documentHtml(quotedInline));
    const listRoot = mountHtml(documentHtml(listed));
    try {
      expect(quoteRoot.querySelector("blockquote details summary")?.textContent).toBe("More");
      expect(quoteRoot.querySelector("blockquote details strong")?.textContent).toBe("inside");
      expect(inlineRoot.querySelector("blockquote details strong")?.textContent).toBe("bold");
      expect(listRoot.querySelector("li details summary")?.textContent).toBe("Listed");
      expect(listRoot.querySelector("li details strong")?.textContent).toBe("deep");
    } finally {
      quoteRoot.remove();
      inlineRoot.remove();
      listRoot.remove();
    }
  });

  it("does not scroll punctuation or emoji fragments to the section fallback", () => {
    const root = mountHtml(
      '<h1 id="md-h-section">Section</h1><h1 id="md-h-section-1">???</h1><a href="#!!!">one</a><a href="#😀">two</a><a href="#section">three</a>',
    );
    try {
      const scrolled: string[] = [];
      const heading = root.querySelector<HTMLElement>("#md-h-section")!;
      heading.scrollIntoView = () => scrolled.push("section");
      root.addEventListener("click", (event) =>
        handleMarkdownLinkClick(
          event as unknown as Parameters<typeof handleMarkdownLinkClick>[0],
          { container: root },
        ),
      );
      for (const anchor of root.querySelectorAll("a")) {
        anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      }
      expect(scrolled).toEqual(["section"]);
    } finally {
      root.remove();
    }
  });

  it("slugifies long unclosed HTML openers in linear time", () => {
    const started = performance.now();
    expect(slugifyHeading("<".repeat(100_000))).toBe("section");
    expect(slugifyHeading("<a".repeat(50_000)).length).toBeGreaterThan(0);
    expect(slugifyHeading("<a>".repeat(20_000))).toBe("section");
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("opens query-and-fragment links relative to the containing file and ignores query-only links", () => {
    const root = mountHtml(
      '<a href="?q#f">query</a><a href="?q">only</a><a href="./page.md?q=1#frag">file</a>',
    );
    try {
      const calls: (readonly [string, string | undefined])[] = [];
      root.addEventListener("click", (event) =>
        handleMarkdownLinkClick(
          event as unknown as Parameters<typeof handleMarkdownLinkClick>[0],
          {
            basePath: "/home/agent/docs/README.md",
            onOpenFile: (path, anchor) => calls.push([path, anchor]),
          },
        ),
      );
      for (const anchor of root.querySelectorAll("a")) {
        anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      }
      expect(calls).toEqual([["/home/agent/docs/page.md", "frag"]]);
    } finally {
      root.remove();
    }
  });

  it("prevents raw HTML from spoofing interactive tasks or duplicate task ids", () => {
    const source = [
      '<span data-md-task="1" id="md-task-0" class="md-check md-checked" tabindex="0">fake</span>',
      "",
      "- [ ] real",
    ].join("\n");
    const root = mountHtml(documentHtml(source, { interactiveTasks: true }));
    try {
      const checks = [...root.querySelectorAll<HTMLElement>(".md-check")];
      expect(checks).toHaveLength(1);
      expect(checks[0].id).toBe("md-task-0");
      expect(checks[0].getAttribute("role")).toBe("checkbox");
      const fake = [...root.querySelectorAll("span")].find(
        (span) => span.textContent === "fake",
      );
      expect(fake?.hasAttribute("id")).toBe(false);
      expect(fake?.getAttribute("role")).toBeNull();
      const ids = [...root.querySelectorAll("[id]")].map((node) => node.id);
      expect(new Set(ids).size).toBe(ids.length);
    } finally {
      root.remove();
    }
  });

  it("renders raw HTML local images in footnote footers with image options", () => {
    const source =
      'See[^1].\n\n[^1]: Raw <img src="./pic.png" alt="Pic"> and ![Mark](./mark.png)\n';
    const resolvedImages = new Map<string, string | null>([
      ["/home/agent/docs/pic.png", "data:image/png;base64,AAAA"],
      ["/home/agent/docs/mark.png", "data:image/png;base64,BBBB"],
    ]);
    const parsed = parseMarkdownDocument(source, {
      basePath: "/home/agent/docs/README.md",
      resolvedImages,
    });
    const html = parsed.segments
      .map((segment) => (segment.kind === "html" ? segment.html : ""))
      .join("");
    const root = mountHtml(html);
    try {
      const images = [...root.querySelectorAll<HTMLImageElement>(".md-footnotes img")];
      expect(images.map((image) => image.getAttribute("src"))).toEqual([
        "data:image/png;base64,AAAA",
        "data:image/png;base64,BBBB",
      ]);
      expect(parsed.imagePaths.sort()).toEqual([
        "/home/agent/docs/mark.png",
        "/home/agent/docs/pic.png",
      ]);
    } finally {
      root.remove();
    }
  });

  it("allocates many duplicate heading and footnote reference ids in linear time", () => {
    const headingSource = "# Foo\n".repeat(20_000);
    const headingStarted = performance.now();
    const headings = parseMarkdownDocument(headingSource);
    const headingElapsed = performance.now() - headingStarted;
    expect(headings.fallbackText, "heading fallback").toBeUndefined();
    expect(headings.segments[0]?.kind).toBe("html");
    expect(headings.segments[0]?.kind === "html" ? headings.segments[0].html : "").toContain(
      'id="md-h-foo-19999"',
    );
    expect(headingElapsed, "20k duplicate headings").toBeLessThan(2_000);

    const referenceSource = `${"X[^n]".repeat(10_000)}\n\n[^n]: note\n`;
    const referenceStarted = performance.now();
    const references = parseMarkdownDocument(referenceSource);
    const referenceElapsed = performance.now() - referenceStarted;
    expect(references.fallbackText, "reference fallback").toBeUndefined();
    expect(references.segments[0]?.kind).toBe("html");
    expect(references.segments[0]?.kind === "html" ? references.segments[0].html : "").toContain(
      'id="md-fnref-n-9999"',
    );
    expect(referenceElapsed, "10k repeated footnote refs").toBeLessThan(2_000);
  });

  it("rejects raw HTML ids that spoof generated heading, footnote, reference, and marker ids", () => {
    const source = [
      '<span id="md-h-foo">fake heading</span>',
      '<span id="&#109;d-h-foo">entity heading</span>',
      '<span id="md-fn-n">fake note</span>',
      '<span id="md-fnref-n">fake ref</span>',
      '<span id="&#109;d-fnref-n">entity ref</span>',
      '<span data-md-id="fake" id="md-h-bar" class="md-unknown hl-keyword">fake marker</span>',
      "",
      "# Foo",
      "",
      "Real[^n]",
      "",
      "[^n]: note",
    ].join("\n");
    const parsed = parseMarkdownDocument(source, { interactiveTasks: true });
    const html = parsed.segments
      .map((segment) => (segment.kind === "html" ? segment.html : ""))
      .join("");
    expect(html).not.toContain("data-md-id");
    const root = mountHtml(html);
    try {
      const ids = [...root.querySelectorAll("[id]")].map((node) => node.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toEqual(expect.arrayContaining(["md-h-foo", "md-fn-n", "md-fnref-n"]));
      for (const text of [
        "fake heading",
        "entity heading",
        "fake note",
        "fake ref",
        "entity ref",
      ]) {
        const fake = [...root.querySelectorAll("span")].find((span) => span.textContent === text)!;
        expect(fake.hasAttribute("id"), text).toBe(false);
        expect(fake.getAttribute("role"), text).toBeNull();
      }
      const marker = [...root.querySelectorAll("span")].find(
        (span) => span.textContent === "fake marker",
      )!;
      expect(marker.hasAttribute("id")).toBe(false);
      expect(marker.getAttribute("role")).toBeNull();
      expect(marker.getAttribute("class")).toBe("hl-keyword");
    } finally {
      root.remove();
    }
  });

  it("matches marked blockquote tab normalization for nested tasks and decoys", () => {
    const decoy = "> \t> - [ ] decoy\n> - [ ] real\n";
    expect(taskMarkers(decoy)).toEqual([false]);
    expect(toggleMarkdownTask(decoy, 0)).toBe("> \t> - [ ] decoy\n> - [x] real\n");
    expect(toggleMarkdownTask(decoy, 1)).toBe(decoy);
    const nested = ">\t>   - [ ] real\n> - [ ] second\n";
    expect(taskMarkers(nested)).toEqual([false, false]);
    expect(toggleMarkdownTask(nested, 0)).toBe(
      ">\t>   - [x] real\n> - [ ] second\n",
    );
    expect(toggleMarkdownTask(nested, 1)).toBe(
      ">\t>   - [ ] real\n> - [x] second\n",
    );
    expect(taskMarkers("> \t> - [ ] x\n")).toEqual([]);
    expect(taskMarkers(">\t>   - [ ] x\n")).toEqual([false]);
  });

  it("protects quoted link titles with parentheses from footnote substitution", () => {
    const source = '[x](https://e.com "t) [^1]") real[^1].\n\n[^1]: note\n';
    const root = mountHtml(documentHtml(source));
    try {
      expect(root.querySelectorAll(".md-fnref")).toHaveLength(1);
      const link = root.querySelector<HTMLAnchorElement>('a[href^="https://e.com"]')!;
      expect(link.getAttribute("href")).toBe("https://e.com");
      expect(link.getAttribute("title")).toBe("t) [^1]");
      expect(link.querySelector(".md-fnref")).toBeNull();
    } finally {
      root.remove();
    }
  });

  it("handles many unmatched inline destinations in linear time during footnote substitution", () => {
    const source = `${"[x](".repeat(12_000)}[^1]\n\n[^1]: note\n`;
    const started = performance.now();
    const parsed = parseMarkdownDocument(source);
    const elapsed = performance.now() - started;
    expect(parsed.fallbackText).toBeUndefined();
    expect(elapsed).toBeLessThan(2_000);
    const html = parsed.segments
      .map((segment) => (segment.kind === "html" ? segment.html : ""))
      .join("");
    expect(html).toContain("md-fnref");
  });

  it("preserves ordered list numbering after extracting nested mermaid fences", () => {
    const parseOrdered = (start: number) => {
      const lines = [
        `${start}. First`,
        `${start + 1}. \`\`\`mermaid`,
        "   graph TD; A-->B;",
        "   ```",
        `${start + 2}. Third`,
      ].join("\n");
      const parsed = parseMarkdownDocument(lines);
      expect(parsed.segments.map((segment) => segment.kind)).toEqual(["html", "mermaid", "html"]);
      const before = mountHtml(parsed.segments[0].kind === "html" ? parsed.segments[0].html : "");
      const after = mountHtml(parsed.segments[2].kind === "html" ? parsed.segments[2].html : "");
      try {
        expect(before.querySelector("ol li")?.textContent).toBe("First");
        const list = after.querySelector("ol")!;
        expect(list.getAttribute("start")).toBe(String(start + 2));
        expect(list.querySelector("li")?.textContent).toBe("Third");
      } finally {
        before.remove();
        after.remove();
      }
    };
    parseOrdered(1);
    parseOrdered(5);
    const firstFence = ["5. ```mermaid", "   graph TD; A-->B;", "   ```", "6. Second"].join("\n");
    const parsedFirst = parseMarkdownDocument(firstFence);
    expect(parsedFirst.segments.map((segment) => segment.kind)).toEqual(["mermaid", "html"]);
    const second = mountHtml(
      parsedFirst.segments[1].kind === "html" ? parsedFirst.segments[1].html : "",
    );
    try {
      expect(second.querySelector("ol")?.getAttribute("start")).toBe("6");
      expect(second.querySelector("ol li")?.textContent).toBe("Second");
    } finally {
      second.remove();
    }
  });

  it("recognizes mermaid info strings and nested mermaid fences", () => {
    const withInfo = parseMarkdownDocument("```Mermaid title=demo\ngraph TD; A-->B;\n```\n");
    expect(withInfo.segments.map((segment) => segment.kind)).toEqual(["mermaid"]);
    expect(withInfo.segments[0]).toEqual({ kind: "mermaid", code: "graph TD; A-->B;" });
    const quoted = parseMarkdownDocument(
      "> ```mermaid title=demo\n> graph TD; A-->B;\n> ```\n",
    );
    expect(quoted.segments.some((segment) => segment.kind === "mermaid")).toBe(true);
    const listed = parseMarkdownDocument(
      "- Before\n- ```mermaid\n  graph TD; A-->B;\n  ```\n",
    );
    expect(listed.segments.map((segment) => segment.kind)).toEqual(["html", "mermaid"]);
    const mermaidSegment = listed.segments.find((segment) => segment.kind === "mermaid");
    expect(mermaidSegment?.kind === "mermaid" ? mermaidSegment.code : "").toContain(
      "graph TD; A-->B;",
    );
  });
});

describe("core invariants", () => {
  it("slugify and markdown path helpers behave deterministically", () => {
    expect(isMarkdownPath("a.MD")).toBe(true);
    expect(isMarkdownPath("a.txt")).toBe(false);
    expect(slugifyHeading("Hello   World!")).toBe("hello-world");
    expect(slugifyHeading("***")).toBe("section");
    expect(resolveSandboxPath("/home/agent/docs/README.md", "./img/pic.png")).toBe(
      "/home/agent/docs/img/pic.png",
    );
    expect(resolveSandboxPath("/home/agent/README.md", "../logo.svg?x=1#frag")).toBe(
      "/home/logo.svg",
    );
    expect(resolveSandboxPath("/home/agent/README.md", "/etc/hosts")).toBe("/etc/hosts");
    expect(resolveSandboxPath("/home/agent/README.md", "a%23b.md")).toBe("/home/agent/a#b.md");
  });

  it("toggles simple, nested, ordered, blockquote, and CRLF tasks", () => {
    expect(toggleMarkdownTask("- [ ] one\n  - [x] two\n1. [ ] three\n", 0)).toBe(
      "- [x] one\n  - [x] two\n1. [ ] three\n",
    );
    expect(toggleMarkdownTask("- [X] one\n", 0)).toBe("- [ ] one\n");
    expect(toggleMarkdownTask("> - [ ] quote\n", 0)).toBe("> - [x] quote\n");
    const crlf = "- [ ] one\r\n- [ ] two\r\n";
    expect(toggleMarkdownTask(crlf, 1)).toBe("- [ ] one\r\n- [x] two\r\n");
    expect(toggleMarkdownTask("- [ ] one\n", 9)).toBe("- [ ] one\n");
  });

  it("parses nested tokens with marked and aligns simple task indexes", () => {
    const source = [
      "- [ ] parent",
      "  - [x] child",
      "- [ ] sibling",
      "",
      "1. [ ] ordered",
      "",
      "> - [ ] quoted",
      "",
    ].join("\n");
    expect(taskMarkers(source)).toEqual([false, true, false, false, false]);
    for (let index = 0; index < 5; index += 1) {
      const toggled = toggleMarkdownTask(source, index);
      const before = taskMarkers(source);
      const after = taskMarkers(toggled);
      const expected = [...before];
      expected[index] = !expected[index];
      expect(after, `index ${index}`).toEqual(expected);
    }
    const tokens = new Lexer({ gfm: true }).lex(source);
    expect(tokens.length).toBeGreaterThan(0);
  });

  it("keeps headings, footnotes, details, tables, and reference links working", () => {
    const source = [
      "# Hello World",
      "",
      "# Hello World",
      "",
      "| Left | Center | Right |",
      "| :--- | :---: | ---: |",
      "| [ref][r] | [^n] | `x | y` |",
      "",
      "[r]: https://example.com",
      "[^n]: Footnote body",
      "",
      "<details><summary>More</summary>",
      "",
      "**hidden**",
      "</details>",
      "",
    ].join("\n");
    const root = mountHtml(documentHtml(source));
    try {
      expect([...root.querySelectorAll("h1")].map((h) => h.id)).toEqual([
        "md-h-hello-world",
        "md-h-hello-world-1",
      ]);
      expect(root.querySelector("th.md-align-center")).not.toBeNull();
      expect(root.querySelector("td.md-align-right")).not.toBeNull();
      const refLink = root.querySelector<HTMLAnchorElement>("td a");
      expect(refLink?.getAttribute("href")).toBe("https://example.com");
      expect(root.querySelector(".md-footnotes li")?.textContent).toContain("Footnote body");
      expect(root.querySelector("details strong")?.textContent).toBe("hidden");
    } finally {
      root.remove();
    }
  });

  it("renders reference links on both sides of a mermaid segment", () => {
    const source = [
      "[r]: https://example.com/ref",
      "",
      "[before][r]",
      "",
      "```mermaid",
      "graph TD; A-->B;",
      "```",
      "",
      "[after][r]",
      "",
    ].join("\n");
    const parsed = parseMarkdownDocument(source);
    expect(parsed.segments.map((s) => s.kind)).toEqual(["html", "mermaid", "html"]);
    const before = mountHtml(parsed.segments[0].kind === "html" ? parsed.segments[0].html : "");
    const after = mountHtml(parsed.segments[2].kind === "html" ? parsed.segments[2].html : "");
    try {
      expect(before.querySelector("a")?.getAttribute("href")).toBe("https://example.com/ref");
      expect(after.querySelector("a")?.getAttribute("href")).toBe("https://example.com/ref");
    } finally {
      before.remove();
      after.remove();
    }
  });

  it("bounds deep block and inline nesting via fallback text", () => {
    const block = `${"> ".repeat(40)}deep`;
    const blockResult = parseMarkdownDocument(block);
    expect(blockResult.fallbackText).toBe(block);
    expect(blockResult.segments).toEqual([]);
    const rendered = renderMarkdown(block);
    expect(rendered.kind).toBe("text");
    const inline = `${"[".repeat(200)}x`;
    const started = performance.now();
    const inlineResult = parseMarkdownDocument(inline);
    expect(performance.now() - started).toBeLessThan(5000);
    expect(
      inlineResult.fallbackText === inline ||
        inlineResult.segments.every((s) => s.kind === "mermaid" || typeof s.html === "string"),
    ).toBe(true);
  });

  it("handles truncation and maxLength boundaries without throwing", () => {
    const small = parseMarkdownDocument("abcdef", { maxLength: 3 });
    expect(small.truncated).toBe(true);
    const renderedSmall = renderMarkdown("# abcdef", 4);
    expect(renderedSmall.truncated).toBe(true);
    const long = `${"a".repeat(MAX_MARKDOWN_LENGTH - 1)}😀b`;
    const result = parseMarkdownDocument(long);
    expect(result.truncated).toBe(true);
    expect(result.segments.length).toBeGreaterThan(0);
  });

  it("handles click interception for fragments, relative files, external and inert schemes", async () => {
    const opened: { url: string }[] = [];
    const previous = (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
      invoke: (command: string, args?: Record<string, unknown>) => {
        if (command === "plugin:opener|open_url") {
          opened.push(args as { url: string });
          return Promise.resolve();
        }
        return Promise.reject(new Error(`unexpected ${command}`));
      },
    };
    const root = mountHtml(
      [
        '<a href="#target">frag</a>',
        '<a href="./src/app.ts#L10">file</a>',
        '<a href="mailto:a@example.com">mail</a>',
        '<a href="//evil.example/x">proto</a>',
        '<a href="javascript:alert(1)">js</a>',
        '<a href="https://example.com/ok">ext</a>',
      ].join(""),
    );
    try {
      const calls: (readonly [string, string | undefined])[] = [];
      root.addEventListener("click", (event) => {
        handleMarkdownLinkClick(event as unknown as Parameters<typeof handleMarkdownLinkClick>[0], {
          container: root,
          basePath: "/home/agent/docs/README.md",
          onOpenFile: (path, anchor) => calls.push([path, anchor]),
        });
      });
      const anchors = [...root.querySelectorAll("a")];
      for (const anchor of anchors) {
        anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      }
      await Promise.resolve();
      expect(calls).toEqual([["/home/agent/docs/src/app.ts", "L10"]]);
      expect(opened).toEqual([{ url: "https://example.com/ok" }]);
    } finally {
      root.remove();
      (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = previous;
    }
  });
});

describe("sanitizer invariants", () => {
  const documentAllowedTags = new Set([
    "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "ul", "ol", "li", "strong", "em",
    "del", "code", "pre", "blockquote", "a", "table", "thead", "tbody", "tr", "th", "td",
    "div", "span", "img", "sup", "sub", "details", "summary", "section",
  ]);
  const baseAllowedAttrs = new Set([
    "href", "src", "alt", "title", "id", "class", "tabindex", "start", "open",
    "referrerpolicy", "loading",
  ]);

  function assertDocumentClean(html: string, label: string) {
    const root = mountHtml(html);
    try {
      for (const element of root.querySelectorAll("*")) {
        const tag = element.tagName.toLowerCase();
        expect(documentAllowedTags.has(tag), `${label}: tag ${tag}`).toBe(true);
        const isTask =
          tag === "span" && element.classList.contains("md-check") && /^md-task-\d+$/.test(element.id);
        for (const attr of element.attributes) {
          const name = attr.name.toLowerCase();
          expect(name.startsWith("on"), `${label}: event handler ${name}`).toBe(false);
          expect(name.startsWith("data-"), `${label}: data attr ${name}`).toBe(false);
          if (name.startsWith("aria-") || name === "role") {
            expect(isTask, `${label}: aria/role on ${tag}.${name}`).toBe(true);
            continue;
          }
          expect(baseAllowedAttrs.has(name), `${label}: attr ${name} on ${tag}`).toBe(true);
        }
        if (element.id) {
          expect(element.id, `${label}: id ${element.id}`).toMatch(
            /^md-(?:h-[\p{L}\p{N}-]+|task-\d+|fn-[\p{L}\p{N}-]+|fnref-[\p{L}\p{N}-]+)$/u,
          );
        }
        if (element.getAttribute("class")) {
          for (const token of (element.getAttribute("class") ?? "").split(/\s+/)) {
            expect(token, `${label}: class ${token}`).toMatch(/^(?:md-|hl-|sr-only$)/);
          }
        }
        if (tag === "a") {
          const href = element.getAttribute("href") ?? "";
          expect(
            /^\s*(?:javascript|vbscript|data|file):/i.test(href),
            `${label}: unsafe href ${href}`,
          ).toBe(false);
        }
        if (tag === "img") {
          const src = element.getAttribute("src") ?? "";
          expect(
            src.startsWith("data:image/") || /^https:\/\//i.test(src),
            `${label}: unsafe img src ${src}`,
          ).toBe(true);
        }
      }
    } finally {
      root.remove();
    }
  }

  it("holds against adversarial XSS payloads across markdown and raw HTML surfaces", () => {
    const payloads = [
      "<script>alert(1)</script>",
      '<img src="x" onerror="alert(1)">',
      '<img src="https://example.com/a.png" onerror="alert(1)" style="position:fixed">',
      '<a href="javascript:alert(1)" onclick="alert(1)">x</a>',
      '<a href="JaVaScRiPt:alert(1)">x</a>',
      '<a href="java\nscript:alert(1)">x</a>',
      '<a href="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;:alert(1)">x</a>',
      '<a href="data:text/html,<script>alert(1)</script>">x</a>',
      '<a href="vbscript:msgbox(1)">x</a>',
      '<a href="file:///etc/passwd">x</a>',
      '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
      '<object data="https://example.com/x.swf"></object>',
      '<embed src="https://example.com/x.swf">',
      '<svg><script>alert(1)</script><a xlink:href="javascript:alert(1)">x</a></svg>',
      '<math><mtext><img src=x onerror=alert(1)></mtext></math>',
      '<form action="https://evil.example"><input name="p" type="password"><button>go</button></form>',
      '<style>body{background:url(javascript:alert(1))}</style>',
      '<div style="background:url(javascript:alert(1))" class="evil" data-x="1" aria-label="x">styled</div>',
      '<details open ontoggle="alert(1)"><summary>x</summary>y</details>',
      '<span id="x" class="md-check md-checked" tabindex="0" role="button">fake</span>',
      '<img src="data:image/svg+xml,<svg onload=alert(1)>">',
      '<img src="http://example.com/insecure.png">',
      '<img src="//example.com/proto.png">',
      '<img src="https://example.com/ok.png" srcset="https://example.com/2x.png 2x">',
      "[x](javascript:alert(1))",
      "[x](data:text/html,<script>alert(1)</script>)",
      "![x](javascript:alert(1))",
      "![x](http://example.com/insecure.png)",
      "![x](//example.com/proto.png)",
      "![x](https://example.com/ok.png)",
      "![x](data:image/png;base64,AAAA)",
      "[x](https://example.com/ok)",
      "# <img src=x onerror=alert(1)>",
      "```js\" onmouseover=\"alert(1)\nconst x = 1;\n```",
      "| a | b |\n| :-: | --: |\n| <img src=x onerror=alert(1)> | [x](javascript:alert(1)) |",
      "[^x<script>alert(1)</script>]: note\n\nref[^x<script>alert(1)</script>]",
      "<details><summary><img src=x onerror=alert(1)></summary>[x](javascript:alert(1))</details>",
      "<pre><code>&lt;img src=x onerror=alert(1)&gt;</code></pre>",
      "<!-- <img src=x onerror=alert(1)> -->",
      '"><img src=x onerror=alert(1)>',
      "- [ ] <img src=x onerror=alert(1)>",
      "<table><tr><td><img src=x onerror=alert(1)></td></tr></table>",
    ];
    const variants = [":emoji:", ":smile:", "café", "日本語", "a\u0000b", "a\r\nb"];
    for (let index = 0; index < payloads.length; index += 1) {
      const payload = payloads[index];
      const docHtml = documentHtml(`${payload}\n\n${variants[index % variants.length]}`, {
        basePath: "/home/agent/docs/README.md",
        interactiveTasks: true,
      });
      assertDocumentClean(docHtml, `document payload ${index}`);
      const rendered = renderMarkdown(`${payload}\n\n${variants[index % variants.length]}`);
      if (rendered.kind === "html") {
        const root = mountHtml(rendered.html);
        try {
          const strictTags = new Set([
            "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "ul", "ol", "li", "strong",
            "em", "del", "code", "pre", "blockquote", "a", "table", "thead", "tbody", "tr",
            "th", "td",
          ]);
          for (const element of root.querySelectorAll("*")) {
            const tag = element.tagName.toLowerCase();
            expect(strictTags.has(tag), `strict payload ${index}: tag ${tag}`).toBe(true);
            for (const attr of element.attributes) {
              const name = attr.name.toLowerCase();
              if (name === "tabindex" && tag === "pre" && attr.value === "0") continue;
              expect(name === "href", `strict payload ${index}: attr ${name}`).toBe(true);
            }
          }
        } finally {
          root.remove();
        }
      }
    }
  });

  it("seeded fuzz keeps task indexes aligned for supported list syntax", () => {
    let seed = 0x1234abcd;
    const next = () => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return seed / 0x100000000;
    };
    const markers = ["-", "*", "+", "1.", "1)"];
    for (let caseIndex = 0; caseIndex < 80; caseIndex += 1) {
      const newline = next() > 0.5 ? "\r\n" : "\n";
      const itemCount = 1 + Math.floor(next() * 8);
      const lines: string[] = [];
      const expected: boolean[] = [];
      for (let item = 0; item < itemCount; item += 1) {
        const depth = Math.floor(next() * 2);
        const quoted = next() > 0.65;
        const indent = "  ".repeat(depth);
        const prefix = quoted ? `${indent}> ` : indent;
        const checked = next() > 0.5;
        const marker = markers[Math.floor(next() * markers.length)];
        lines.push(
          `${prefix}${marker} [${checked ? (next() > 0.5 ? "x" : "X") : " "}] item ${caseIndex}-${item}`,
        );
        expected.push(checked);
      }
      const source = lines.join(newline) + newline;
      expect(taskMarkers(source), `case ${caseIndex}`).toEqual(expected);
      const target = Math.floor(next() * itemCount);
      const toggled = toggleMarkdownTask(source, target);
      const flipped = [...expected];
      flipped[target] = !flipped[target];
      expect(taskMarkers(toggled), `case ${caseIndex} index ${target}`).toEqual(flipped);
    }
  });

  it("seeded fuzz resolves sandbox paths without dot segments or throw", () => {
    let seed = 0x0badf00d;
    const next = () => {
      seed = (Math.imul(seed, 22695477) + 1) >>> 0;
      return seed / 0x100000000;
    };
    const parts = ["a", "b", ".", "..", "", "%2e%2e", "sp%20ace", "%23hash", "dir"];
    for (let caseIndex = 0; caseIndex < 200; caseIndex += 1) {
      const baseParts = ["home", "agent", `dir${caseIndex % 3}`, "README.md"];
      const base = `/${baseParts.join("/")}`;
      let href = "";
      const count = 1 + Math.floor(next() * 6);
      const segments: string[] = [];
      for (let i = 0; i < count; i += 1) {
        segments.push(parts[Math.floor(next() * parts.length)]);
      }
      href = next() > 0.85 ? `/${segments.join("/")}` : segments.join("/");
      if (next() > 0.7) href += (next() > 0.5 ? "?q=1" : "#frag");
      const resolved = resolveSandboxPath(base, href);
      expect(resolved.startsWith("/"), `case ${caseIndex}`).toBe(true);
      expect(resolved.split("/").every((part) => part !== "." && part !== "..")).toBe(true);
      expect(resolved.includes("?q=1") || resolved.includes("#frag")).toBe(false);
    }
  });

  it("random malformed markdown never escapes sanitizer invariants", () => {
    let seed = 0x5eed1234;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const pieces = [
      "<", ">", "&", '"', "'", "/", "`", "```", "~~~", "# ", "## ", "- [ ] ", "- [x] ",
      "> ", "    ", "\t", "\r\n", "\n", "[", "]", "(", ")", "!", "[^1]", "[^a]: ",
      "<details>", "</details>", "<summary>", "</summary>", "<img src=x onerror=alert(1)>",
      "javascript:alert(1)", "https://example.com/x.png", "data:text/html,x", "```mermaid\n",
      "| a |\n| - |\n", "<script>alert(1)</script>", "<!--", "-->", "café", "😀", "\u0000",
      "\u202e", "onerror=alert(1)", "style=\"color:red\"",
    ];
    for (let caseIndex = 0; caseIndex < 250; caseIndex += 1) {
      let source = "";
      const length = 4 + Math.floor(next() * 20);
      for (let i = 0; i < length; i += 1) {
        source += pieces[Math.floor(next() * pieces.length)];
      }
      const parsed = parseMarkdownDocument(source, {
        basePath: "/home/agent/docs/README.md",
        interactiveTasks: next() > 0.5,
      });
      for (const segment of parsed.segments) {
        if (segment.kind === "html") {
          assertDocumentClean(segment.html, `random case ${caseIndex}`);
        }
      }
      const rendered = renderMarkdown(source);
      expect(["html", "text"]).toContain(rendered.kind);
    }
  });
});
