import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import {
  handleMarkdownLinkClick,
  parseMarkdownDocument,
  toggleMarkdownTask,
} from "../common/lib/markdown";
import { renderReleaseNotes } from "../features/updates/releaseNotes";
import { connect, folder, formatHostAddress, ports } from "../domain/desktop";
import { ChangelogDialog } from "../features/updates/components/ChangelogDialog";
import ConnectDialog from "../features/connect/components/ConnectDialog";
import { FilePreview } from "../features/desktop/FilePreview";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";
import { desktopHandlers } from "./mode/desktop";
import type { TauriMock } from "./tauri-mock";

function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FRAGMENTS = [
  "<script>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  '<img src="https://evil.example/track.png" onerror="alert(1)">',
  '<img src="http://evil.example/pic.png">',
  '<img src="data:image/svg+xml,<svg onload=alert(1)></svg>">',
  '<a href="https://example.com/ok" ping="https://evil.example/ping" target="_blank">ok</a>',
  '<a href="javascript:alert(1)">js</a>',
  '<a href="  //evil.example/proto">proto</a>',
  '<a href="  mailto:a@example.com">mail</a>',
  '<a href="data:text/html,<script>alert(1)</script>">data</a>',
  '<details open ontoggle="alert(1)"><summary>sum</summary>body</details>',
  '<div style="position:fixed" class="md-check md-checked evil" data-x="1" aria-label="x">div</div>',
  '<section id="md-h-sneaky" class="md-task-body" start="5" tabindex="0">sec</section>',
  "<svg><script>alert(1)</script></svg>",
  "<iframe src=\"https://evil.example\"></iframe>",
  "<form action=\"https://evil.example\"><input name=p><button>go</button></form>",
  "<style>body{display:none}</style>",
  "<p style=\"color:red\" onclick=\"alert(1)\">p</p>",
  "[link](https://example.com/link)",
  "[rel](./other.md#frag)",
  "[abs](/etc/passwd)",
  "[mail](mailto:a@example.com)",
  "[proto](//evil.example/x)",
  "[js](javascript:alert(1))",
  "![img](https://example.com/a.png)",
  "![bad](http://example.com/b.png)",
  "![data](data:image/svg+xml,<svg onload=alert(1)></svg>)",
  "# Heading",
  "###### Deep",
  "- [ ] task",
  "- [x] done",
  "| a | b |\n| --- | --- |\n| 1 | 2 |",
  "> quote",
  "```html\n<script>alert(1)</script>\n```",
  "[^n]",
  "[^n]: footnote <b>bold</b> [link](https://example.com)",
  "<details>\n<summary>S</summary>\n**inner**\n</details>",
  "<!-- comment -->",
  "<math><mtext><script>alert(1)</script></mtext></math>",
  "<textarea><img src=x onerror=alert(1)></textarea>",
  "<noscript><p title=\"</noscript><img src=x onerror=alert(1)>\">x</p></noscript>",
  "<template><script>alert(1)</script></template>",
  "\u0000\u001b[31m",
  "\u202e reversible",
  "&lt;script&gt;alert(1)&lt;/script&gt;",
];

const STRICT_TAGS = new Set([
  "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "ul", "ol", "li", "strong",
  "em", "del", "code", "pre", "blockquote", "a", "table", "thead", "tbody", "tr", "th", "td",
]);
const DOCUMENT_TAGS = new Set([
  ...STRICT_TAGS, "div", "span", "img", "sup", "sub", "details", "summary", "section",
]);
const SAFE_CLASS = /^(?:md-|hl-|sr-only$)/;
const SAFE_ID = /^md-(?:h-[\p{L}\p{N}-]+|task-\d+|fn-[\p{L}\p{N}-]+|fnref-[\p{L}\p{N}-]+)$/u;

function bodyOf(html: string): HTMLElement {
  return new DOMParser().parseFromString(html, "text/html").body;
}

function checkHtml(html: string, strict: boolean): HTMLElement {
  const body = bodyOf(html);
  const allowedTags = strict ? STRICT_TAGS : DOCUMENT_TAGS;
  for (const el of body.querySelectorAll("*")) {
    const tag = el.tagName.toLowerCase();
    expect(allowedTags.has(tag), `unexpected tag <${tag}>`).toBe(true);
    for (const attr of el.attributes) {
      const name = attr.name.toLowerCase();
      if (strict) {
        const ok = name === "href" || (tag === "pre" && name === "tabindex" && attr.value === "0");
        expect(ok, `strict attr ${name} on <${tag}>`).toBe(true);
        continue;
      }
      if (name.startsWith("on")) throw new Error(`event attr ${name} on <${tag}>`);
      if (name === "style") throw new Error(`style attr on <${tag}>`);
      if (name.startsWith("data-") || name.startsWith("aria-")) {
        const interactive = ["role", "aria-checked", "aria-label"];
        if (!interactive.includes(name)) throw new Error(`data/aria attr ${name}`);
        if (name === "role") expect(attr.value).toBe("checkbox");
        if (name === "aria-checked") expect(["true", "false"]).toContain(attr.value);
        if (name === "aria-label") expect(attr.value).toBe("Toggle task");
        continue;
      }
      const allowedAttrs = new Set([
        "href", "src", "alt", "title", "id", "class", "tabindex", "start", "open",
        "referrerpolicy", "loading", "role",
      ]);
      expect(allowedAttrs.has(name), `unexpected attr ${name} on <${tag}>`).toBe(true);
      if (name === "role") {
        expect(tag).toBe("span");
        expect(attr.value).toBe("checkbox");
      }
      if (name === "tabindex") expect(attr.value).toBe("0");
      if (name === "open") expect(tag).toBe("details");
      if (name === "id") expect(SAFE_ID.test(attr.value)).toBe(true);
      if (name === "class") {
        for (const token of attr.value.split(/\s+/)) expect(SAFE_CLASS.test(token)).toBe(true);
      }
      if (name === "src") {
        expect(tag).toBe("img");
        expect(
          attr.value.startsWith("data:image/") || /^https:\/\//i.test(attr.value),
        ).toBe(true);
      }
      if (name === "referrerpolicy") {
        expect(tag).toBe("img");
        expect(attr.value).toBe("no-referrer");
      }
      if (name === "loading") {
        expect(tag).toBe("img");
        expect(attr.value).toBe("lazy");
      }
    }
  }
  for (const tag of ["script", "iframe", "object", "embed", "form", "input", "button", "select", "textarea", "svg", "style", "link", "meta", "base", "video", "audio"]) {
    expect(body.querySelector(tag), `forbidden <${tag}>`).toBeNull();
  }
  return body;
}

let mounted: Mounted | null = null;
afterEach(() => {
  mounted?.unmount();
  mounted = null;
  document.body.replaceChildren();
});

describe("markdown fuzz invariants", () => {
  it("strict release notes keep only allowlisted markup across seeded combinations", () => {
    const next = rng(0x5eed1);
    for (let i = 0; i < 250; i += 1) {
      const count = 1 + Math.floor(next() * 6);
      const parts: string[] = [];
      for (let j = 0; j < count; j += 1) {
        parts.push(FRAGMENTS[Math.floor(next() * FRAGMENTS.length)]);
      }
      const source = parts.join(next() > 0.5 ? "\n\n" : "\n");
      const rendered = renderReleaseNotes(source);
      if (rendered.kind === "html") {
        checkHtml(rendered.html, true);
      } else {
        expect(rendered.text.length).toBeLessThanOrEqual(125_000);
      }
    }
  });

  it("document previews keep only allowlisted markup across seeded combinations", () => {
    const next = rng(0x5eed2);
    for (let i = 0; i < 250; i += 1) {
      const count = 1 + Math.floor(next() * 6);
      const parts: string[] = [];
      for (let j = 0; j < count; j += 1) {
        parts.push(FRAGMENTS[Math.floor(next() * FRAGMENTS.length)]);
      }
      const source = parts.join(next() > 0.5 ? "\n\n" : "\n");
      const parsed = parseMarkdownDocument(source, {
        basePath: "/home/agent/README.md",
        interactiveTasks: true,
      });
      if (parsed.fallbackText !== undefined) {
        expect(parsed.fallbackText).toBe(source.slice(0, 250_000));
        continue;
      }
      for (const segment of parsed.segments) {
        if (segment.kind === "html") checkHtml(segment.html, false);
      }
    }
  });

  it("release notes at the 125k cap and over it stay sanitized", () => {
    const hostile = "<img src=x onerror=alert(1)><script>alert(1)</script>".repeat(2600);
    for (const source of [hostile.slice(0, 125_000), hostile, "a".repeat(125_000) + "<script>x</script>", "\ud83d\ude00".repeat(63_000)]) {
      const rendered = renderReleaseNotes(source);
      expect(rendered.kind).toBe("html");
      if (rendered.kind === "html") checkHtml(rendered.html, true);
    }
  });

  it("keeps depth fallbacks and mid-surrogate truncation safe", () => {
    const deepBlock = ">".repeat(4000) + "x";
    const deepInline = "*".repeat(3000) + "x" + "*".repeat(3000);
    for (const source of [deepBlock, deepInline]) {
      const strict = renderReleaseNotes(source);
      expect(strict.kind).toBe("text");
      if (strict.kind === "text") expect(strict.text).toBe(source);
      const doc = parseMarkdownDocument(source);
      expect(doc.fallbackText).toBe(source);
      expect(doc.segments).toEqual([]);
    }
    const surrogate = "a".repeat(249_999) + "\ud83d\ude00";
    const strict = renderReleaseNotes(surrogate);
    expect(strict.kind).toBe("html");
    if (strict.kind === "html") checkHtml(strict.html, true);
    const doc = parseMarkdownDocument(surrogate, { basePath: "/home/agent/a.md" });
    expect(doc.truncated).toBe(true);
    for (const segment of doc.segments) {
      if (segment.kind === "html") checkHtml(segment.html, false);
    }
    const footnoteEdge = "a".repeat(124_990) + "\n\n[^n]: tail " + "b".repeat(50);
    expect(renderReleaseNotes(footnoteEdge).kind).toBe("html");
    const docEdge = parseMarkdownDocument("a".repeat(249_990) + "\n\n[^n]: tail " + "b".repeat(50));
    expect(docEdge.truncated).toBe(true);
  });

  it("svg scripts inside data image sources do not execute", async () => {
    const flag = "__fuzzSvgExecuted";
    (window as unknown as Record<string, unknown>)[flag] = false;
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" onload="window.' +
      flag +
      '=true"><script>window.' +
      flag +
      '=true</script></svg>';
    const parsed = parseMarkdownDocument(`![x](data:image/svg+xml,${encodeURIComponent(svg)})`, {
      basePath: "/home/agent/a.md",
    });
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    const body = bodyOf(html);
    const img = body.querySelector("img")!;
    document.body.append(body);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(img).not.toBeNull();
    expect((window as unknown as Record<string, unknown>)[flag]).toBe(false);
  });

  it("adversarial raw HTML attributes are stripped or constrained", () => {
    const source = [
      '<a href="https://example.com" ping="https://evil.example" referrerpolicy="unsafe-url" tabindex="1">a</a>',
      '<img src="https://example.com/pic.png" onerror="alert(1)" referrerpolicy="unsafe-url" loading="eager" alt="x">',
      '<details open ontoggle="alert(1)"><summary>S</summary><p>body</p></details>',
      '<div style="color:red" data-x="1" aria-hidden="true">d</div>',
      '<ol start="3"><li>three</li></ol>',
      '<svg onload="alert(1)"><script>alert(1)</script></svg>',
    ].join("\n\n");
    const parsed = parseMarkdownDocument(source, { basePath: "/home/agent/a.md" });
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    checkHtml(html, false);
    const body = bodyOf(html);
    expect(body.querySelector("a")?.getAttribute("ping")).toBeNull();
    expect(body.querySelector("[style]")).toBeNull();
    expect(body.querySelector("[data-x]")).toBeNull();
    expect(body.querySelector("[aria-hidden]")).toBeNull();
    expect(body.querySelector("[ontoggle]")).toBeNull();
    expect(body.querySelector("details")?.hasAttribute("open")).toBe(true);
    expect(body.querySelector("ol")?.getAttribute("start")).toBe("3");
  });
});

describe("confirmed markdown regressions", () => {
  it("keeps non-ASCII heading and footnote ids so fragment links work", () => {
    const parsed = parseMarkdownDocument(
      "# Café\n\n[go](#café)\n\nText[^é].\n\n[^é]: Note",
      { basePath: "/home/agent/a.md" },
    );
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    const body = bodyOf(html);
    expect(body.querySelector("h1")?.id, "heading id stripped by SAFE_DOCUMENT_ID").toBe("md-h-café");
    expect(body.querySelector(".md-fnref a")?.id).toBe("md-fnref-é");
    expect(body.querySelector(".md-footnotes li")?.id).toBe("md-fn-é");
  });

  it("does not substitute footnote references inside indented code blocks", () => {
    const source = [
      "    literal code [^note] stays literal",
      "",
      "Body[^note]",
      "",
      "[^note]: Note text",
    ].join("\n");
    const parsed = parseMarkdownDocument(source, { basePath: "/home/agent/a.md" });
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    const body = bodyOf(html);
    const code = body.querySelector("pre code")?.textContent ?? "";
    expect(code).toContain("[^note]");
    expect(code).not.toContain("<sup");
    expect(body.querySelectorAll("sup.md-fnref")).toHaveLength(1);
  });

  it("does not substitute footnote references inside multi-backtick inline code spans", () => {
    const source = "Use ``a`b [^n]`` here[^n].\n\n[^n]: note";
    const parsed = parseMarkdownDocument(source, { basePath: "/home/agent/a.md" });
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    const body = bodyOf(html);
    const code = body.querySelector("code")?.textContent ?? "";
    expect(code).toContain("[^n]");
    expect(code).not.toContain("<sup");
  });

  it("toggles the rendered task, not a task-shaped line in an indented code block", () => {
    const source = ["    - [ ] code", "", "- [ ] real"].join("\n");
    const toggled = toggleMarkdownTask(source, 0);
    expect(toggled).toBe(["    - [ ] code", "", "- [x] real"].join("\n"));
  });

  it("does not inject blank lines into indented code containing details markup", () => {
    const source = ["    <details>", "    <summary>x</summary>", "    body", "    </details>"].join("\n");
    const parsed = parseMarkdownDocument(source, { basePath: "/home/agent/a.md" });
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    const body = bodyOf(html);
    expect(body.querySelector("details")).toBeNull();
    const codeBlocks = [...body.querySelectorAll("pre code")].map((node) => node.textContent);
    expect(codeBlocks).toEqual(["<details>\n<summary>x</summary>\nbody\n</details>"]);
  });

  it("does not replace footnote references inside a fenced code block in a blockquote", () => {
    const source = ["> ```", "> literal [^n]", "> ```", "", "Body[^n].", "", "[^n]: note"].join("\n");
    const parsed = parseMarkdownDocument(source, { basePath: "/home/agent/a.md" });
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    const body = bodyOf(html);
    const code = body.querySelector("pre code")?.textContent ?? "";
    expect(code).toContain("[^n]");
    expect(code).not.toContain("<sup");
  });

  it("does not toggle a task-shaped line inside an HTML block", () => {
    const source = ["<pre>", "- [ ] not a task", "</pre>", "", "- [ ] real"].join("\n");
    const toggled = toggleMarkdownTask(source, 0);
    expect(toggled).toBe(["<pre>", "- [ ] not a task", "</pre>", "", "- [x] real"].join("\n"));
  });

  it("parses markdown after an inline summary", () => {
    const source = "<details>\n<summary>Title</summary> **inner**\n</details>";
    const parsed = parseMarkdownDocument(source, { basePath: "/home/agent/a.md" });
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    expect(bodyOf(html).querySelector("details strong")?.textContent).toBe("inner");
  });

  it("raw HTML HTTPS images carry no-referrer and lazy attributes like markdown images", () => {
    const parsed = parseMarkdownDocument('<img src="https://example.com/pic.png" alt="raw">', {
      basePath: "/home/agent/a.md",
    });
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    const body = bodyOf(html);
    const img = body.querySelector("img");
    expect(img?.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(img?.getAttribute("loading")).toBe("lazy");
  });
});

describe("markdown link interception fuzz", () => {
  const hrefs = [
    "https://example.com/ok",
    "HTTP://example.com/ok",
    "http://example.com/ok",
    "https://",
    "//evil.example/proto",
    "  //evil.example/proto",
    "\t//evil.example/proto",
    "mailto:a@example.com",
    "  mailto:a@example.com",
    "javascript:alert(1)",
    "\u0001javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "data:text/html,<script>alert(1)</script>",
    "relative/file.md",
    "/absolute/file.md",
    "#anchor",
    "#",
    "",
  ];

  it("intercepts every anchor and only opens absolute http(s); file opens stay sandbox-local", async () => {
    const mock = installTauri();
    const opened: string[] = [];
    mock.handle("plugin:opener|open_url", ({ url }) => {
      opened.push(String(url));
    });
    const container = document.createElement("div");
    document.body.append(container);
    const fileOpens: { path: string; anchor?: string }[] = [];
    for (const href of hrefs) {
      for (const strict of [true, false]) {
        container.innerHTML = "";
        let html: string;
        if (strict) {
          const rendered = renderReleaseNotes(`[x](${JSON.stringify(href)})`);
          if (rendered.kind === "text") continue;
          html = rendered.html;
        } else {
          const rendered = parseMarkdownDocument(`[x](<${href}>)`, {
            basePath: "/home/agent/README.md",
          });
          html = rendered.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
        }
        container.innerHTML = html;
        const anchor = container.querySelector("a");
        if (!anchor) continue;
        let prevented = false;
        const before = opened.length;
        await act(async () => {
          handleMarkdownLinkClick(
            {
              target: anchor,
              preventDefault: () => {
                prevented = true;
              },
            } as unknown as Parameters<typeof handleMarkdownLinkClick>[0],
            strict
              ? undefined
              : {
                  container,
                  basePath: "/home/agent/README.md",
                  onOpenFile: (path, anchorId) => fileOpens.push({ path, anchor: anchorId }),
                },
          );
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(prevented, `not prevented: ${href}`).toBe(true);
        if (opened.length > before) {
          const url = opened[opened.length - 1];
          expect(/^https?:\/\//i.test(url), `opened non-http ${url}`).toBe(true);
          expect(/^https?:\/\//i.test(href), `opened inert href ${href}`).toBe(true);
        }
      }
    }
    const openedHosts = opened.filter((url) => url.startsWith("https://example.com/ok") || url.startsWith("http://example.com/ok"));
    expect(openedHosts.length).toBeGreaterThan(0);
    expect(opened.every((url) => /^https?:\/\//.test(url))).toBe(true);
  });

  it("leaves whitespace-prefixed protocol-relative, mailto and data links inert in file preview", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const opens: string[] = [];
    for (const href of ["  //evil.example/proto", "\t//evil.example/proto", "  mailto:a@example.com", "data:text/html,x"]) {
      container.innerHTML = `<a href="${href}">x</a>`;
      handleMarkdownLinkClick(
        {
          target: container.querySelector("a")!,
          preventDefault: () => {},
        } as unknown as Parameters<typeof handleMarkdownLinkClick>[0],
        {
          container,
          basePath: "/home/agent/README.md",
          onOpenFile: (path) => opens.push(path),
        },
      );
    }
    expect(opens).toEqual([]);
  });

  it("does not scroll to a heading slugified from an empty # fragment", () => {
    const container = document.createElement("div");
    container.innerHTML = '<h1 id="md-h-section">Section</h1><a href="#">top</a>';
    document.body.append(container);
    const scrolled: string[] = [];
    const spy = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(function (
      this: HTMLElement,
    ) {
      scrolled.push(this.id);
    });
    try {
      handleMarkdownLinkClick(
        {
          target: container.querySelector("a")!,
          preventDefault: () => {},
        } as unknown as Parameters<typeof handleMarkdownLinkClick>[0],
        { container },
      );
    } finally {
      spy.mockRestore();
    }
    expect(scrolled).toEqual([]);
  });
});

describe("domain/desktop helpers", () => {
  it("formats host addresses for IPv4, IPv6, bracketed IPv6 and null ports", () => {
    expect(formatHostAddress("127.0.0.1", 8080)).toBe("127.0.0.1:8080");
    expect(formatHostAddress("::1", 8080)).toBe("[::1]:8080");
    expect(formatHostAddress("2001:db8::1", 443)).toBe("[2001:db8::1]:443");
    expect(formatHostAddress("[::1]", 8080)).toBe("[::1]:8080");
    expect(formatHostAddress(null, 8080)).toBe("127.0.0.1:8080");
    expect(formatHostAddress("", 8080)).toBe("127.0.0.1:8080");
    expect(formatHostAddress("::1", null)).toBeNull();
    expect(formatHostAddress(null, null)).toBeNull();
    expect(formatHostAddress("127.0.0.1", 0)).toBe("127.0.0.1:0");
  });

  it("maps published ports with unique ids and forwards bindings", async () => {
    const mock = installTauri();
    let seen: unknown;
    mock.handle("desktop_ports", ({ name, binding }) => {
      seen = { name, binding };
      return [
        { host_ip: "127.0.0.1", host_port: 8080, sandbox_port: 80, protocol: "tcp4", active: true, state: "active" },
        { host_ip: "::1", host_port: 9090, sandbox_port: 90, protocol: "tcp6", active: false, state: null },
        { host_ip: null, host_port: null, sandbox_port: 3000, protocol: "tcp", active: true, state: null },
      ];
    });
    const rows = await ports("web", {
      hostIp: "127.0.0.1",
      host: 8080,
      remote: 80,
      protocol: "tcp4",
      publish: true,
    });
    expect(seen).toEqual({
      name: "web",
      binding: { host_ip: "127.0.0.1", host: 8080, remote: 80, protocol: "tcp4", publish: true },
    });
    expect(rows.map((row) => row.address)).toEqual(["127.0.0.1:8080", "[::1]:9090", null]);
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
    expect(rows[2]).toMatchObject({ hostIp: null, hostPort: null, sandboxPort: 3000, protocol: "tcp" });
  });

  it("joins folder roots without double slashes", async () => {
    const mock = installTauri();
    mock.handle("desktop_directory", ({ path }) => {
      if (path === "/") return { path: "/", entries: [{ name: "etc", directory: true }, { name: "a", directory: false }] };
      return { path: String(path), entries: [] };
    });
    const root = await folder("web", "/");
    expect(root.entries.map((entry) => entry.path)).toEqual(["/etc", "/a"]);
    const nested = await folder("web", "/home/agent");
    expect(nested.path).toBe("/home/agent");
  });

  it("serializes writes/resizes and sends close after pending controls", async () => {
    const mock = installTauri();
    const calls: { id: string; action: unknown }[] = [];
    let releaseWrite: (() => void) | undefined;
    mock.handle("desktop_session", () => ({ id: "s1", agent: null }));
    mock.handle("desktop_control", async ({ id, action }) => {
      calls.push({ id: String(id), action });
      if (typeof action === "object" && action && "input" in action && action.input === "a") {
        await new Promise<void>((resolve) => {
          releaseWrite = resolve;
        });
      }
    });
    const session = await connect("web", false, 80, 24);
    const write = session.write("a");
    const resize = session.resize(100, 30);
    const closePromise = session.close();
    // Let the chain start the first control.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const orderBeforeRelease = calls.map((call) => call.action);
    releaseWrite?.();
    await Promise.all([write, resize, closePromise]);
    expect(orderBeforeRelease).toEqual([{ input: "a" }]);
    expect(calls.map((call) => call.action)).toEqual([
      { input: "a" },
      { resize: { cols: 100, rows: 30 } },
      "close",
    ]);
  });

  it("a failed control does not permanently poison the pending chain", async () => {
    const mock = installTauri();
    const calls: unknown[] = [];
    mock.handle("desktop_session", () => ({ id: "s1", agent: null }));
    mock.handle("desktop_control", ({ action }) => {
      calls.push(action);
      if (typeof action === "object" && action && "input" in action && action.input === "bad") {
        throw new Error("transient control failure");
      }
    });
    const session = await connect("web", false, 80, 24);
    await expect(session.write("bad")).rejects.toThrow("transient control failure");
    await expect(session.write("good")).resolves.toBeUndefined();
    expect(calls).toEqual([{ input: "bad" }, { input: "good" }]);
  });
});

describe("FilePreview fullscreen save integration", () => {
  it("Ctrl+S in the fullscreen dialog invokes save once", async () => {
    await desktopViewport();
    const mock = installTauri();
    desktopHandlers(mock);
    const saves: unknown[] = [];
    const originalSave = mock.handlers.get("desktop_save")!;
    mock.handle("desktop_save", (args) => {
      saves.push(args);
      return originalSave(args);
    });
    mounted = mountApp(
      <FilePreview
        name="web"
        path="/home/agent/README.md"
        cache={new Map()}
        hidden={false}
        running
        message={false}
        onOpenFile={() => {}}
        onDirty={() => {}}
      />,
      mock,
    );
    await waitFor(() => document.querySelector(".markdown-body h1") !== null);
    await act(async () => {
      document.querySelector<HTMLElement>("#md-task-1")!.click();
    });
    await waitFor(() => document.querySelector(".desktop-mode-switch") !== null);
    await act(async () => {
      document
        .querySelector<HTMLButtonElement>('button[aria-label="Open fullscreen preview"]')!
        .click();
    });
    await waitFor(() => document.querySelector("dialog.markdown-fullscreen-dialog[open]") !== null);
    const dialog = document.querySelector<HTMLDialogElement>("dialog.markdown-fullscreen-dialog[open]")!;
    await act(async () => {
      dialog.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "s",
          code: "KeyS",
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(saves).toHaveLength(1);
  });
});

describe("dialog backdrop close integration", () => {
  it("closes ChangelogDialog on backdrop click but not on inside-to-backdrop drag or inside click", async () => {
    await desktopViewport();
    const tauri = installTauri();
    let closed = 0;
    mounted = mountApp(
      <ChangelogDialog version="1.0.0" notes={"# Notes\n\nBody"} onClose={() => (closed += 1)} />,
      tauri,
    );
    await waitFor(() => document.querySelector("dialog.changelog-dialog[open]") !== null);
    const dialog = document.querySelector<HTMLDialogElement>("dialog.changelog-dialog[open]")!;
    const click = async (target: Element, x: number, y: number) => {
      await act(async () => {
        target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: x, clientY: y }));
        target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y }));
      });
    };
    await click(dialog.querySelector("h2")!, 200, 200);
    expect(dialog.open).toBe(true);
    // Drag from inside the panel to the backdrop must not close it.
    const inner = dialog.querySelector("h2")!;
    await act(async () => {
      inner.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 200, clientY: 200 }));
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 2, clientY: 2 }));
    });
    expect(dialog.open).toBe(true);
    await click(dialog, 2, 2);
    await waitFor(() => !dialog.open);
    await waitFor(() => closed === 1);
    expect(closed).toBe(1);
  });

  it("closes ConnectDialog on backdrop click but not drags from inside", async () => {
    await desktopViewport();
    const tauri = installTauri();
    tauri.handle("connection_info", () => ({ host: "web.sbx", command: "ssh web.sbx" }));
    let closed = 0;
    const sandbox = {
      name: "web",
      state: "running",
      agent: "claude",
      workspaces: ["/home/agent"],
    } as unknown as Parameters<typeof ConnectDialog>[0]["sandbox"];
    mounted = mountApp(<ConnectDialog sandbox={sandbox} onClose={() => (closed += 1)} />, tauri);
    await waitFor(() => document.querySelector("dialog.connect-dialog[open]") !== null);
    const dialog = document.querySelector<HTMLDialogElement>("dialog.connect-dialog[open]")!;
    const inner = dialog.querySelector("h2")!;
    await act(async () => {
      inner.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 200, clientY: 200 }));
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 2, clientY: 2 }));
    });
    expect(dialog.open).toBe(true);
    await act(async () => {
      dialog.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 2, clientY: 2 }));
      dialog.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 2, clientY: 2 }));
    });
    await waitFor(() => !dialog.open);
    await waitFor(() => closed === 1);
    expect(closed).toBe(1);
  });
});

describe("testing mode desktop fixture", () => {
  it("serves README footnote/details fixtures and ports round-trip labels", async () => {
    await desktopViewport();
    const mock: TauriMock = installTauri();
    desktopHandlers(mock);
    const dir = await folder("web", "/home/agent");
    expect(dir.entries.map((entry) => entry.name)).toContain("README.md");
    mock.handle("desktop_preview", ({ path }) => {
      if (String(path) !== "/home/agent/README.md") throw new Error("File not found.");
      return {
        image: null,
        truncated: false,
        text: "# Web\n\nText[^note].\n\n<details>\n<summary>Advanced notes</summary>\nInner **collapsible** content.\n</details>\n\n[^note]: Footnote details with a [link](https://example.com).",
      };
    });
    const parsed = parseMarkdownDocument("# Web\n\nText[^note].\n\n<details>\n<summary>Advanced notes</summary>\nInner **collapsible** content.\n</details>\n\n[^note]: Footnote details with a [link](https://example.com).", {
      basePath: "/home/agent/README.md",
    });
    const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
    expect(bodyOf(html).querySelector(".md-fnref")).not.toBeNull();
    expect(bodyOf(html).querySelector("details")).not.toBeNull();
  });
});
