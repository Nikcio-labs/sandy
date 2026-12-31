import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { highlightCode } from "../common/lib/highlight";
import { parseMarkdownDocument, renderMarkdown } from "../common/lib/markdown";
import { MermaidBlock } from "../common/components/MermaidBlock";
import { MarkdownView } from "../common/components/MarkdownView";
import { waitFor } from "./wait";

const ALLOWED_HL_CLASSES = new Set([
  "hl-diff-hunk", "hl-diff-meta", "hl-diff-add", "hl-diff-del",
  "hl-comment", "hl-tag", "hl-string", "hl-attr", "hl-keyword", "hl-number",
]);

function assertSafeHighlight(code: string, lang?: string): HTMLElement {
  const html = highlightCode(code, lang);
  const body = new DOMParser().parseFromString(`<code>${html}</code>`, "text/html").body;
  const codeEl = body.querySelector("code")!;
  expect(codeEl.textContent).toBe(code.replace(/\r\n?/g, "\n"));
  for (const el of codeEl.querySelectorAll("*")) {
    expect(el.tagName).toBe("SPAN");
    expect([...el.attributes].map((a) => a.name)).toEqual(["class"]);
    expect(ALLOWED_HL_CLASSES.has(el.className)).toBe(true);
  }
  return codeEl;
}

describe("highlightCode", () => {
  it("highlights diff hunks, metadata, additions, and deletions while escaping HTML", () => {
    const diff = [
      "diff --git a/app.ts b/app.ts",
      "--- a/app.ts",
      "+++ b/app.ts",
      "@@ -1,2 +1,2 @@",
      "-const a = '<script>';",
      "+const a = '<div>&\"ok\"</div>';",
      " unchanged",
    ].join("\n");
    const el = assertSafeHighlight(diff, "diff");
    expect(el.querySelectorAll(".hl-diff-meta")).toHaveLength(3);
    expect(el.querySelector(".hl-diff-hunk")?.textContent).toBe("@@ -1,2 +1,2 @@");
    expect(el.querySelector(".hl-diff-del")?.textContent).toBe("-const a = '<script>';");
    expect(el.querySelector(".hl-diff-add")?.textContent).toBe("+const a = '<div>&\"ok\"</div>';");
    expect(assertSafeHighlight("+added", "patch").querySelector(".hl-diff-add")).not.toBeNull();
  });

  it("highlights core languages and escapes hostile markup across every language family", () => {
    const samples: [string, string, string][] = [
      ["ts", 'const n = 42; // <script>alert(1)</script>\nconst s = "a&b";', ".hl-keyword"],
      ["rust", 'pub fn main() { /* x */ let x = 1; }', ".hl-keyword"],
      ["py", '# comment\ndef run(): return "ok"', ".hl-comment"],
      ["go", 'func main() { s := `hi` }', ".hl-string"],
      ["cpp", 'int main() { return 0; }', ".hl-number"],
      ["sh", '#!/bin/sh\nexport X="1"', ".hl-keyword"],
      ["sql", '-- note\nSELECT 1 FROM users WHERE id = 2', ".hl-keyword"],
      ["css", '/* a */ @media { color: "red"; }', ".hl-comment"],
      ["json", '{"key": true, "n": -3.5, "s": "<img onerror=1>"}', ".hl-attr"],
      ["yaml", '# cfg\n[section]\nname: "val"\nenabled: true\nport: 8080', ".hl-attr"],
      ["html", '<!-- c --><div data-x="1" class=\'a\'>&amp;</div>', ".hl-tag"],
      ["md", '# Title\n- [x] done\n> quote\nUse `code` and **bold**', ".hl-keyword"],
      ["unknown", '<img src=x onerror="alert(1)"> & \'quote\'', ""],
    ];
    for (const [lang, code, expectedSelector] of samples) {
      const el = assertSafeHighlight(code, lang);
      if (expectedSelector) expect(el.querySelector(expectedSelector), lang).not.toBeNull();
    }
  });

  it("keeps hostile fenced code blocks escaped inside markdown and renderMarkdown", () => {
    const payload = '<img src="https://evil.example/p.png" onerror="alert(1)">';
    for (const lang of ["yaml", "json", "md", "html", "js"]) {
      const parsed = parseMarkdownDocument(`\`\`\`${lang}\n${payload}\n\`\`\``);
      const html = parsed.segments.map((s) => (s.kind === "html" ? s.html : "")).join("");
      const body = new DOMParser().parseFromString(html, "text/html").body;
      expect(body.querySelector("img")).toBeNull();
      expect(body.querySelector("pre code")?.textContent).toBe(payload);
    }
    const strict = renderMarkdown(`\`\`\`html\n${payload}\n\`\`\``);
    expect(strict.kind).toBe("html");
    if (strict.kind === "html") {
      expect(new DOMParser().parseFromString(strict.html, "text/html").body.querySelector("img")).toBeNull();
    }
  });

  it("scans pathological inputs in linear O(n) time", () => {
    const cases: [string, string][] = [
      ["html", "a".repeat(32_000)],
      ["html", "<!--".repeat(16_000)],
      ["js", '\\"'.repeat(16_000)],
      ["js", "/*a".repeat(20_000)],
      ["json", '\\"'.repeat(8_000)],
      ["yaml", '\\"'.repeat(8_000)],
    ];
    for (const [lang, input] of cases) {
      const start = performance.now();
      highlightCode(input, lang);
      expect(performance.now() - start, `${lang} pathological`).toBeLessThan(500);
    }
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

describe("MermaidBlock and MarkdownView integration", () => {
  it("renders valid mermaid as an SVG data-URI image and falls back cleanly on invalid or empty input", async () => {
    const el = mount(<MermaidBlock code={"graph LR\n  A[Café] --> B[Done]"} />);
    await waitFor(() => !!el.querySelector("img.md-mermaid-img"));
    const src = el.querySelector<HTMLImageElement>("img.md-mermaid-img")!.src;
    expect(src.startsWith("data:image/svg+xml;base64,")).toBe(true);

    act(() => root!.render(<MermaidBlock code={"not valid mermaid $$$"} />));
    await waitFor(() => !!el.querySelector(".md-mermaid-error"));
    expect(el.querySelector(".md-mermaid-error pre code")?.textContent).toBe("not valid mermaid $$$");

    act(() => root!.render(<MermaidBlock code={"   "} />));
    await waitFor(() => !!el.querySelector(".md-mermaid-error"));
  });

  it("retries base-dir image fallback only for root-relative paths and ignores spoofed task controls", async () => {
    const calls: string[] = [];
    const resolveImage = async (path: string) => {
      calls.push(path);
      return path === "/home/agent/docs/logo.svg" ? "data:image/svg+xml;base64,PHN2Zy8+" : null;
    };
    const onToggleTask = vi.fn();
    const el = mount(
      <MarkdownView
        source={
          '![Root](/logo.svg)\n\n![Parent](../secret.png)\n\n<span id="md-task-0" class="md-check" role="checkbox">fake</span>'
        }
        basePath="/home/agent/docs/README.md"
        resolveImage={resolveImage}
        onToggleTask={onToggleTask}
      />,
    );
    await waitFor(() => !!el.querySelector('img[alt="Root"]'));
    expect(calls).toContain("/logo.svg");
    expect(calls).toContain("/home/agent/docs/logo.svg");
    expect(calls).toContain("/home/agent/secret.png");
    expect(calls).not.toContain("/home/agent/docs/home/agent/secret.png");

    el.querySelector<HTMLElement>("span")?.click();
    expect(onToggleTask).not.toHaveBeenCalled();
  });
});
