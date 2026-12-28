import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { highlightCode } from "../common/lib/highlight";
import {
  parseMarkdownDocument,
  renderMarkdown,
  type ParsedMarkdownDocument,
} from "../common/lib/markdown";
import { MermaidBlock } from "../common/components/MermaidBlock";
import { MarkdownView } from "../common/components/MarkdownView";
import { renderMermaidSVG } from "beautiful-mermaid";
import { waitFor } from "./wait";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function htmlToDom(html: string): HTMLDivElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
}

function textOfHighlight(code: string, lang?: string): string {
  return htmlToDom(highlightCode(code, lang)).textContent ?? "";
}

function segmentDom(parsed: ParsedMarkdownDocument): HTMLDivElement {
  const host = document.createElement("div");
  for (const segment of parsed.segments) {
    if (segment.kind === "html") {
      const wrapper = document.createElement("div");
      wrapper.innerHTML = segment.html;
      while (wrapper.firstChild) host.appendChild(wrapper.firstChild);
    }
  }
  return host;
}

function structureViolations(html: string): string[] {
  const host = htmlToDom(html);
  const problems: string[] = [];
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) return;
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      if (el.tagName !== "SPAN") {
        problems.push(`unexpected <${el.tagName.toLowerCase()}>`);
        return;
      }
      const attrs = [...el.attributes].map((attr) => attr.name);
      const cls = el.getAttribute("class") ?? "";
      if (attrs.length !== 1 || attrs[0] !== "class" || !/^hl-[a-z-]+$/.test(cls)) {
        problems.push(
          `unexpected span attributes class=${JSON.stringify(cls)} attrs=${JSON.stringify(attrs)}`,
        );
      }
      for (const child of el.childNodes) visit(child);
      return;
    }
    problems.push(`unexpected nodeType=${node.nodeType} ${JSON.stringify(node.textContent)}`);
  };
  for (const child of host.childNodes) visit(child);
  return problems;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FUZZ_TOKENS = [
  "a",
  "Z",
  "0",
  "9",
  " ",
  "\n",
  "\t",
  "_",
  "-",
  ".",
  "/",
  "//",
  "/*",
  "*/",
  "\\",
  '"',
  "'",
  "`",
  "<",
  ">",
  "&",
  "=",
  "#",
  "*",
  "%",
  "!",
  "?",
  ":",
  ";",
  ",",
  "(",
  ")",
  "[",
  "]",
  "{",
  "}",
  "é",
  "你",
  "😀",
  "&amp;",
  "&lt;",
  "&#39;",
  "<img src=https://evil.example/x.png>",
  "<details><summary>x</summary>y</details>",
  "<a href=https://evil.example/>link</a>",
  "<!--",
  "-->",
  "</code></pre>",
  "<script>alert(1)</script>",
];

function randomCode(rand: () => number, maxTokens = 20): string {
  const count = Math.floor(rand() * maxTokens);
  let out = "";
  for (let i = 0; i < count; i += 1) {
    out += FUZZ_TOKENS[Math.floor(rand() * FUZZ_TOKENS.length)];
  }
  return out;
}

const SAFE_LANGS = [
  "js",
  "mjs",
  "ts",
  "typescript",
  "rust",
  "rs",
  "python",
  "py",
  "go",
  "golang",
  "c",
  "cpp",
  "java",
  "cs",
  "sh",
  "bash",
  "zsh",
  "css",
  "scss",
  "sql",
  "diff",
  "patch",
  "unknown-lang",
  "",
];

const BROKEN_LANGS = ["json", "jsonc", "yaml", "yml", "toml", "html", "xml", "svg", "md", "markdown"];

describe("highlighting DOM invariant fuzz", () => {
  it("preserves text and balanced span-only markup for tokenizer/highlighter languages", () => {
    const rand = mulberry32(0x292_aaaa);
    for (let round = 0; round < 24; round += 1) {
      const code = randomCode(rand);
      for (const lang of SAFE_LANGS) {
        const html = highlightCode(code, lang);
        const problems = structureViolations(html);
        const text = textOfHighlight(code, lang);
        expect(
          problems,
          `lang=${lang} code=${JSON.stringify(code)} html=${JSON.stringify(html)}`,
        ).toEqual([]);
        expect(
          text,
          `lang=${lang} code=${JSON.stringify(code)} html=${JSON.stringify(html)}`,
        ).toBe(code);
      }
    }
  });

  it("preserves text and span-only markup for tokenizer/highlighter languages with targeted edge input", () => {
    const cases = [
      "",
      " ",
      "\n\n",
      "line1\nline2\n",
      'const s = "a &amp; <img src=x> \\\\ \\"quote";',
      "/* unclosed comment\n# still code\n`tick`",
      "'unterminated",
      '"unterminated',
      "`unterminated",
      "const x = 1; // <img src=x onerror=1>\n",
      "SELECT '<a href=https://evil.example>x</a>' FROM t;",
      "diff --git a/x b/x\n@@ -1 +1 @@\n-<b>old</b>\n+<img src=https://evil.example/x.png>\n",
      "x".repeat(400),
      "é你😀\t\u0001\u000b\u001f",
    ];
    for (const lang of SAFE_LANGS) {
      for (const code of cases) {
        const html = highlightCode(code, lang);
        expect(
          structureViolations(html),
          `lang=${lang} code=${JSON.stringify(code)} html=${JSON.stringify(html)}`,
        ).toEqual([]);
        expect(
          textOfHighlight(code, lang),
          `lang=${lang} code=${JSON.stringify(code)} html=${JSON.stringify(html)}`,
        ).toBe(code);
      }
    }
  });

  it("fuzz: broken highlighter families leak raw text or inject DOM nodes", () => {
    const rand = mulberry32(0x292_bbbb);
    const failures: string[] = [];
    const counts = new Map<string, number>();
    for (let round = 0; round < 80; round += 1) {
      const code = randomCode(rand);
      for (const lang of BROKEN_LANGS) {
        const html = highlightCode(code, lang);
        const dom = htmlToDom(html);
        const text = dom.textContent ?? "";
        const problems = structureViolations(html);
        const bad = text !== code || problems.length > 0;
        if (bad) {
          counts.set(lang, (counts.get(lang) ?? 0) + 1);
          if (failures.length < 12) {
            failures.push(
              `lang=${lang} code=${JSON.stringify(code)} -> text=${JSON.stringify(text)} problems=${JSON.stringify(problems)} html=${JSON.stringify(html)}`,
            );
          }
        }
      }
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });

  it("normalizes every documented language alias", () => {
    const aliases: [string, string][] = [
      ["js", "const"],
      ["mjs", "const"],
      ["cjs", "const"],
      ["jsx", "const"],
      ["ts", "const"],
      ["mts", "const"],
      ["cts", "const"],
      ["tsx", "const"],
      ["javascript", "const"],
      ["typescript", "const"],
      ["rs", "fn"],
      ["rust", "fn"],
      ["py", "def"],
      ["python", "def"],
      ["go", "func"],
      ["golang", "func"],
      ["c", "int"],
      ["h", "int"],
      ["cc", "int"],
      ["cpp", "int"],
      ["cxx", "int"],
      ["hpp", "int"],
      ["java", "int"],
      ["cs", "int"],
      ["csharp", "int"],
      ["sh", "if"],
      ["bash", "if"],
      ["zsh", "if"],
      ["shell", "if"],
      ["json", "true"],
      ["jsonc", "true"],
      ["yaml", "true"],
      ["yml", "true"],
      ["toml", "true"],
      ["html", "<div"],
      ["xml", "<div"],
      ["svg", "<div"],
      ["css", "media"],
      ["scss", "media"],
      ["less", "media"],
      ["sql", "select"],
      ["md", "# Heading"],
      ["markdown", "# Heading"],
      ["diff", "+"],
      ["patch", "+"],
    ];
    for (const [lang, sample] of aliases) {
      const html = highlightCode(sample, lang);
      expect(html, `alias ${lang} did not highlight ${sample}`).toContain("hl-");
    }
    for (const [label, code] of [
      ["JS title", "const"],
      ["  TypeScript  ", "const"],
      ["HTML extra", "<div>"],
      ["SQL extra", "select"],
    ] as const) {
      expect(highlightCode(code, label), label).toContain("hl-");
    }
    expect(highlightCode("<img src=x>", "")).not.toContain("<img");
    expect(highlightCode("<img src=x>", "nope")).toBe("&lt;img src=x&gt;");
  });

  it("regression: highlightMarkup leaves raw ampersands", () => {
    expect(
      textOfHighlight("a &amp; b", "html"),
      "highlightMarkup must escape & in unmatched text",
    ).toBe("a &amp; b");
  });

  it("regression: highlightMarkup leaves unclosed comment openers raw", () => {
    expect(
      textOfHighlight("<!--x", "html"),
      "highlightMarkup must escape an unclosed comment opener",
    ).toBe("<!--x");
  });

  it("regression: highlightConfig leaves unmatched YAML text raw", () => {
    const code = "key: <img src=https://evil.example/tracker.png>";
    const html = highlightCode(code, "yaml");
    const dom = htmlToDom(html);
    expect(
      dom.querySelectorAll("img").length,
      `injected elements in config highlight: ${html}`,
    ).toBe(0);
    expect(dom.textContent, `html=${html}`).toBe(code);
  });

  it("regression: highlightMarkdown leaves unmatched Markdown fence text raw", () => {
    const code = "<img src=https://evil.example/tracker.png>";
    const html = highlightCode(code, "md");
    const dom = htmlToDom(html);
    expect(
      dom.querySelectorAll("img").length,
      `injected elements in markdown highlight: ${html}`,
    ).toBe(0);
    expect(dom.textContent, `html=${html}`).toBe(code);
  });

  it("regression: highlightJson leaves unmatched JSON fence text raw", () => {
    const code = "<img src=https://evil.example/tracker.png>";
    const html = highlightCode(code, "json");
    const dom = htmlToDom(html);
    expect(
      dom.querySelectorAll("img").length,
      `injected elements in json highlight: ${html}`,
    ).toBe(0);
    expect(dom.textContent, `html=${html}`).toBe(code);
  });

  it("preserves entity text in config, markdown and json code highlighters", () => {
    expect(textOfHighlight("key: a &amp; b", "yaml"), "yaml text").toBe("key: a &amp; b");
    expect(textOfHighlight("a &amp; b", "md"), "md text").toBe("a &amp; b");
    expect(textOfHighlight("a &amp; b", "json"), "json text").toBe("a &amp; b");
  });

  it("normalizes CRLF and CR line endings in line-based highlighters", () => {
    for (const [lang, code] of [
      ["diff", "+a\r\n\r\n-b\r\n"],
      ["yaml", "key: 1\r\n\r\n# comment\r\n"],
      ["md", "# Title\r\n\r\ntext\r\n"],
    ] as const) {
      const normalized = code.replace(/\r\n?/g, "\n");
      expect(textOfHighlight(code, lang), lang).toBe(normalized);
      expect(textOfHighlight(normalized.replace(/\n/g, "\r"), lang), `${lang} CR`).toBe(normalized);
    }
    expect(textOfHighlight("a\rb", "diff")).toBe("a\nb");
    expect(textOfHighlight("a\rb", "yaml")).toBe("a\nb");
    expect(textOfHighlight("a\rb", "md")).toBe("a\nb");
  });
});

describe("markdown fenced code integration", () => {
  const safeFenceLangs = [
    "js",
    "ts",
    "rust",
    "python",
    "go",
    "c",
    "cpp",
    "java",
    "cs",
    "sh",
    "css",
    "sql",
    "diff",
    "unknown-lang",
  ];
  const hostilePayload =
    '<script>alert(1)</script><img src="https://evil.example/tracker.png"><details open><summary>x</summary>y</details><a href="https://evil.example/">link</a><!-- a &amp; b';

  it("keeps hostile fenced code inside pre/code as text for escaped-token languages", () => {
    for (const lang of safeFenceLangs) {
      const source = `\`\`\`${lang}\n${hostilePayload}\n\`\`\``;
      const parsed = parseMarkdownDocument(source);
      expect(parsed.fallbackText, lang).toBeUndefined();
      const dom = segmentDom(parsed);
      const code = dom.querySelector(".md-codeblock pre code");
      expect(code, `missing code block for ${lang}`).not.toBeNull();
      expect(code!.textContent, `lang=${lang}`).toBe(hostilePayload);
      const bad = [...code!.querySelectorAll("*")].filter(
        (el) => el.tagName !== "SPAN" || !(el.getAttribute("class") ?? "").startsWith("hl-"),
      );
      expect(bad.map((el) => el.tagName), `lang=${lang}`).toEqual([]);
    }
  });

  it("renderMarkdown escapes hostile fenced code", () => {
    const source = `\`\`\`yaml\nkey: <img src="https://evil.example/tracker.png">\n\`\`\``;
    const rendered = renderMarkdown(source);
    expect(rendered.kind).toBe("html");
    if (rendered.kind !== "html") return;
    const dom = htmlToDom(rendered.html);
    expect(dom.querySelectorAll("img").length).toBe(0);
    expect(dom.querySelector("pre code")?.textContent).toContain(
      'key: <img src="https://evil.example/tracker.png">',
    );
  });

  it("regression: YAML fence injects a real remote image", () => {
    const payload = "key: <img src=https://evil.example/tracker.png>";
    const parsed = parseMarkdownDocument(`\`\`\`yaml\n${payload}\n\`\`\``);
    const dom = segmentDom(parsed);
    const code = dom.querySelector(".md-codeblock pre code")!;
    expect(
      [...code.querySelectorAll("img")].map((img) => img.getAttribute("src")),
      `code html=${code.innerHTML}`,
    ).toEqual([]);
    expect(code.textContent).toBe(payload);
  });

  it("regression: Markdown fence injects a real remote image", () => {
    const payload = "<img src=https://evil.example/tracker.png>";
    const parsed = parseMarkdownDocument(`\`\`\`md\n${payload}\n\`\`\``);
    const dom = segmentDom(parsed);
    const code = dom.querySelector(".md-codeblock pre code")!;
    expect(
      [...code.querySelectorAll("img")].map((img) => img.getAttribute("src")),
      `code html=${code.innerHTML}`,
    ).toEqual([]);
    expect(code.textContent).toBe(payload);
  });

  it("regression: JSON fence injects a real remote image", () => {
    const payload = "<img src=https://evil.example/tracker.png>";
    const parsed = parseMarkdownDocument(`\`\`\`json\n${payload}\n\`\`\``);
    const dom = segmentDom(parsed);
    const code = dom.querySelector(".md-codeblock pre code")!;
    expect(
      [...code.querySelectorAll("img")].map((img) => img.getAttribute("src")),
      `code html=${code.innerHTML}`,
    ).toEqual([]);
    expect(code.textContent).toBe(payload);
  });

  it("regression: HTML fence with unclosed comment swallows following markdown", () => {
    const source = "```html\n<!--\n```\n\nAfter **markdown**\n";
    const parsed = parseMarkdownDocument(source);
    const dom = segmentDom(parsed);
    expect(dom.textContent, `segments=${JSON.stringify(parsed.segments)}`).toContain(
      "After markdown",
    );
    const code = dom.querySelector(".md-codeblock pre code");
    expect(code?.textContent, `segments=${JSON.stringify(parsed.segments)}`).toBe("<!--");
  });
});

describe("highlighting pathological performance", () => {
  const timed = (fn: () => string) => {
    const start = performance.now();
    fn();
    return performance.now() - start;
  };

  it("documents parser timings for linear and pathological inputs", () => {
    const results: Record<string, number> = {};
    for (const lang of ["js", "rust", "python", "go", "c", "sh", "css", "sql", "diff", "unknown"]) {
      results[`plain-100k-${lang}`] = timed(() => highlightCode("x".repeat(100_000), lang));
    }
    results["html-long-ident-16k"] = timed(() => highlightCode("a".repeat(16_000), "html"));
    results["html-long-ident-32k"] = timed(() => highlightCode("a".repeat(32_000), "html"));
    results["js-escaped-quote-16k"] = timed(() => highlightCode('\\"'.repeat(8_000), "js"));
    results["js-escaped-quote-32k"] = timed(() => highlightCode('\\"'.repeat(16_000), "js"));
    results["json-escaped-quote-16k"] = timed(() => highlightCode('\\"'.repeat(8_000), "json"));
    results["yaml-escaped-quote-16k"] = timed(() => highlightCode('\\"'.repeat(8_000), "yaml"));
    results["js-unclosed-comment-64k"] = timed(() =>
      highlightCode("/*a".repeat(21_333), "js"),
    );
    results["html-unclosed-comment-64k"] = timed(() =>
      highlightCode("<!--".repeat(16_000), "html"),
    );
    expect(results["html-long-ident-16k"]).toBeGreaterThan(0);
  });

  it("regression: highlightMarkup is quadratic on long identifier runs", () => {
    const ms = timed(() => highlightCode("a".repeat(32_000), "html"));
    expect(ms, "32k chars in html should not take seconds").toBeLessThan(250);
  });

  it("regression: tokenize string regex is quadratic on escaped quote sequences", () => {
    const ms = timed(() => highlightCode('\\"'.repeat(16_000), "js"));
    expect(ms, "32k chars of \\\" in js should be linear").toBeLessThan(150);
  });

  it("regression: config/json quote regex is quadratic on escaped quote sequences", () => {
    const jsonMs = timed(() => highlightCode('\\"'.repeat(8_000), "json"));
    const yamlMs = timed(() => highlightCode('\\"'.repeat(8_000), "yaml"));
    expect(jsonMs, "16k chars of \\\" in json should be linear").toBeLessThan(50);
    expect(yamlMs, "16k chars of \\\" in yaml should be linear").toBeLessThan(50);
  });

  it("regression: unclosed comment regexes are quadratic", () => {
    const jsMs = timed(() => highlightCode("/*a".repeat(21_333), "js"));
    const htmlMs = timed(() => highlightCode("<!--".repeat(16_000), "html"));
    expect(jsMs, "64k chars of unclosed /* in js should be linear").toBeLessThan(100);
    expect(htmlMs, "64k chars of unclosed <!-- in html should be linear").toBeLessThan(100);
  });
});

describe("MermaidBlock integration", () => {
  let host: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = null;
    }
    host?.remove();
    host = null;
  });

  const mount = async (code: string) => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<MermaidBlock code={code} />);
    });
    return host;
  };

  const decodeSvg = (src: string): string => {
    const prefix = "data:image/svg+xml;base64,";
    expect(src.startsWith(prefix)).toBe(true);
    const binary = atob(src.slice(prefix.length));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  };

  it("renders unicode and XML-hostile labels as valid UTF-8 SVG data URLs", async () => {
    const code =
      'graph TD\n  A["héllo 你好 😀 & < > </script>"] --> B["quote \\" amp &amp;"]';
    const el = await mount(code);
    await waitFor(() => el.querySelector<HTMLImageElement>(".md-mermaid-img")?.src !== undefined);
    const img = el.querySelector<HTMLImageElement>(".md-mermaid-img")!;
    expect(el.querySelectorAll("script")).toHaveLength(0);
    expect(el.querySelectorAll("img")).toHaveLength(1);
    const svg = decodeSvg(img.getAttribute("src")!);
    expect(svg).toContain("<svg");
    expect(svg).toContain("héllo 你好 😀");
    expect(svg).not.toContain("</script>");
    expect(svg).not.toContain("<img");
    const xml = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(xml.querySelector("parsererror"), svg.slice(0, 200)).toBeNull();
    expect(xml.documentElement.tagName).toBe("svg");
    await waitFor(() => img.naturalWidth > 0);
  });

  it("shows source and error text safely on invalid mermaid", async () => {
    const code = '<img src=x onerror=alert(1)>';
    const el = await mount(code);
    await waitFor(() => el.querySelector(".md-mermaid-error") !== null);
    expect(el.querySelector(".md-mermaid-img")).toBeNull();
    expect(el.querySelector('img[src="x"]')).toBeNull();
    expect(el.querySelector("figcaption")?.textContent).toContain(
      "Mermaid diagram could not be rendered",
    );
    expect(el.querySelector("pre code")?.textContent).toBe(code);
  });

  it("shows error fallback for empty and whitespace-only mermaid", async () => {
    for (const code of ["", "   \n\t"]) {
      const el = await mount(code);
      await waitFor(() => el.querySelector(".md-mermaid-error") !== null);
      expect(el.querySelector("pre code")?.textContent).toBe(code);
      expect(el.querySelector("figcaption")?.textContent).toContain("Empty mermaid diagram");
      act(() => root!.unmount());
      root = null;
      el.remove();
    }
  });

  it("fuzzes renderMermaidSVG error/success boundary for hostile inputs", () => {
    const rand = mulberry32(0x292_cccc);
    const headers = [
      "graph TD",
      "flowchart LR",
      "sequenceDiagram",
      "classDiagram",
      "erDiagram",
      "stateDiagram-v2",
      "not a diagram",
      "",
    ];
    const bodies = ["A --> B", 'A["</script><img src=x>&amp;你好"] --> B', "A -->", "A -> B"];
    for (let i = 0; i < 40; i += 1) {
      const header = headers[Math.floor(rand() * headers.length)];
      const body = bodies[Math.floor(rand() * bodies.length)];
      const code = `${header}\n${body}`;
      try {
        const svg = renderMermaidSVG(code, { bg: "#ffffff", fg: "#24231f" });
        expect(typeof svg).toBe("string");
        expect(svg.startsWith("<svg")).toBe(true);
        const xml = new DOMParser().parseFromString(svg, "image/svg+xml");
        expect(xml.querySelector("parsererror"), `code=${JSON.stringify(code)}`).toBeNull();
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        expect(String((error as Error).message).length).toBeGreaterThan(0);
      }
    }
  });

  it("strips XML-invalid control characters before encoding the SVG", async () => {
    const code = 'graph TD\n  A["bad\u0001char"] --> B';
    const el = await mount(code);
    await waitFor(() => el.querySelector<HTMLImageElement>(".md-mermaid-img")?.src !== undefined);
    const svg = decodeSvg(el.querySelector<HTMLImageElement>(".md-mermaid-img")!.getAttribute("src")!);
    let hasInvalidControl = false;
    for (const char of svg) {
      const code = char.codePointAt(0)!;
      if ((code < 0x20 && code !== 0x9 && code !== 0xa && code !== 0xd) || code === 0xfffe || code === 0xffff) {
        hasInvalidControl = true;
        break;
      }
    }
    expect(hasInvalidControl).toBe(false);
    const xml = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(xml.querySelector("parsererror")).toBeNull();
  });
});


describe("MarkdownView integration", () => {
  let host: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  afterEach(() => {
    if (root) {
      act(() => root!.unmount());
      root = null;
    }
    host?.remove();
    host = null;
  });

  const mount = async (props: Parameters<typeof MarkdownView>[0]) => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<MarkdownView {...props} />);
    });
    return host;
  };

  it("does not retry parent-relative images under the base directory", async () => {
    const calls: string[] = [];
    const resolveImage = async (path: string) => {
      calls.push(path);
      return null;
    };
    await mount({
      source: "![x](../logo.svg)",
      basePath: "/home/agent/docs/README.md",
      resolveImage,
    });
    await waitFor(() => calls.length >= 1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toEqual(["/home/agent/logo.svg"]);
  });

  it("retries base-dir fallback only for root-relative image paths", async () => {
    const calls: string[] = [];
    const resolveImage = async (path: string) => {
      calls.push(path);
      return null;
    };
    await mount({
      source: "![x](/logo.svg)",
      basePath: "/home/agent/docs/README.md",
      resolveImage,
    });
    await waitFor(() => calls.length >= 2);
    expect(calls).toEqual(["/logo.svg", "/home/agent/docs/logo.svg"]);
  });

  it("scrolls to an anchor once per anchor and nonce across reparses", async () => {
    const scrolled: string[] = [];
    const spy = vi
      .spyOn(HTMLElement.prototype, "scrollIntoView")
      .mockImplementation(function (this: HTMLElement) {
        scrolled.push(this.id);
      });
    const resolveImage = async () => "data:image/png;base64,AAAA";
    try {
      await mount({
        source: "# Target\n\n![x](./pic.png)",
        basePath: "/home/agent/README.md",
        anchor: "target",
        anchorNonce: 1,
        resolveImage,
      });
      await waitFor(() => host!.querySelector('img.md-img[src^="data:image/"]') !== null);
      expect(scrolled).toEqual(["md-h-target"]);
      const stableProps = {
        basePath: "/home/agent/README.md",
        anchor: "target",
        anchorNonce: 1,
        resolveImage,
      };
      await act(async () => {
        root!.render(
          <MarkdownView source={"# Target\n\nmore\n\n![x](./pic.png)"} {...stableProps} />,
        );
      });
      expect(scrolled).toEqual(["md-h-target"]);
      await act(async () => {
        root!.render(
          <MarkdownView
            source={"# Target\n\nmore\n\n![x](./pic.png)"}
            {...stableProps}
            anchorNonce={2}
          />,
        );
      });
      expect(scrolled).toEqual(["md-h-target", "md-h-target"]);
    } finally {
      spy.mockRestore();
    }
  });

  it("ignores spoofed raw HTML task controls when toggling", async () => {
    const toggles: number[] = [];
    await mount({
      source:
        '<span data-md-task="1" id="md-task-0" class="md-check md-checked">fake</span>\n\n- [ ] real',
      onToggleTask: (index) => toggles.push(index),
    });
    const fake = [...host!.querySelectorAll<HTMLElement>("span")].find(
      (span) => span.textContent === "fake",
    )!;
    await act(async () => fake.click());
    expect(toggles).toEqual([]);
    const real = host!.querySelector<HTMLElement>('.md-check[role="checkbox"]')!;
    await act(async () => real.click());
    expect(toggles).toEqual([0]);
  });
});
