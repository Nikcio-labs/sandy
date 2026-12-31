function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const wrap = (kind: string, text: string) => `<span class="hl-${kind}">${escapeHtml(text)}</span>`;
const words = (s: string) => new Set(s.split(" "));

interface LangSpec {
  kw: Set<string>;
  slash?: boolean;
  hash?: boolean;
  dash?: boolean;
  backtick?: boolean;
  ci?: boolean;
  json?: boolean;
  cfg?: boolean;
}

const SPECS: Record<string, LangSpec> = {
  js: {
    kw: words("as async await break case catch class const continue default delete do else enum export extends false finally for from function if import in instanceof interface let new null of return satisfies static super switch this throw true try type typeof undefined var void while yield"),
    slash: true,
    backtick: true,
  },
  rust: {
    kw: words("as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return Self self static struct super trait true type unsafe use where while"),
    slash: true,
  },
  py: {
    kw: words("and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield"),
    hash: true,
  },
  go: {
    kw: words("break case chan const continue default defer else fallthrough false for func go goto if import interface map nil package range return select struct switch true type var"),
    slash: true,
    backtick: true,
  },
  c: {
    kw: words("auto bool break case catch char class const continue default delete do double else enum explicit extern false final float for if implements import in int interface internal long namespace new null nullptr override package private protected public readonly return short signed sizeof static string struct switch template this throw true try typedef typename unsigned using var virtual void while"),
    slash: true,
  },
  sh: {
    kw: words("case do done elif else esac export fi for function if in local readonly return set then unset until while"),
    hash: true,
    backtick: true,
  },
  sql: {
    kw: words("add all alter and as asc between by case create default delete desc distinct drop else end exists false from group having in index inner insert into is join left like limit not null offset on or order outer primary right select set table then true union unique update values when where"),
    dash: true,
    ci: true,
  },
  css: { kw: words("important from to media supports keyframes"), slash: true },
  json: { kw: words("true false null"), json: true },
  cfg: { kw: words("true false null yes no"), hash: true, cfg: true },
};

const ALIASES: Record<string, string> = {
  diff: "diff", patch: "diff",
  js: "js", mjs: "js", cjs: "js", jsx: "js", ts: "js", mts: "js", cts: "js", tsx: "js", javascript: "js", typescript: "js",
  rs: "rust", rust: "rust", py: "py", python: "py", go: "go", golang: "go",
  c: "c", h: "c", cc: "c", cpp: "c", cxx: "c", hpp: "c", java: "c", cs: "c", csharp: "c",
  sh: "sh", bash: "sh", zsh: "sh", shell: "sh", json: "json", jsonc: "json",
  yaml: "cfg", yml: "cfg", toml: "cfg", html: "markup", xml: "markup", svg: "markup",
  css: "css", scss: "css", less: "css", sql: "sql", md: "md", markdown: "md",
};

const isDigit = (c?: string) => c !== undefined && c >= "0" && c <= "9";
const isIdentStart = (c?: string) => c !== undefined && ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_");
const isIdentPart = (c?: string) => isIdentStart(c) || isDigit(c);

function scanStringEnd(code: string, start: number, quote: string, escaped: boolean): number {
  for (let i = start + 1; i < code.length; i += 1) {
    if (escaped && code[i] === "\\" && i + 1 < code.length) i += 1;
    else if (code[i] === quote) return i + 1;
  }
  return -1;
}

function highlightDiff(code: string): string {
  return code
    .split(/\r\n|\r|\n/)
    .map((line) => {
      if (line.startsWith("@@")) return wrap("diff-hunk", line);
      if (/^(?:diff --git|index |--- |\+\+\+ )/.test(line)) return wrap("diff-meta", line);
      if (line.startsWith("+")) return wrap("diff-add", line);
      if (line.startsWith("-")) return wrap("diff-del", line);
      return escapeHtml(line);
    })
    .join("\n");
}

function highlightMarkup(code: string): string {
  let out = "", plain = 0, i = 0;
  const take = (start: number, end: number, kind: string) => {
    if (start > plain) out += escapeHtml(code.slice(plain, start));
    out += wrap(kind, code.slice(start, end));
    i = plain = end;
  };
  while (i < code.length) {
    if (code.startsWith("<!--", i)) {
      const close = code.indexOf("-->", i + 4);
      take(i, close === -1 ? code.length : close + 3, "comment");
      continue;
    }
    const ch = code[i];
    if (ch === "<" && (isIdentStart(code[i + 1]) || (code[i + 1] === "/" && isIdentStart(code[i + 2])))) {
      let end = i + (code[i + 1] === "/" ? 2 : 1);
      while (end < code.length && (isIdentPart(code[end]) || code[end] === ":" || code[end] === "-")) end += 1;
      take(i, end, "tag");
      continue;
    }
    if (ch === '"' || ch === "'") {
      const end = scanStringEnd(code, i, ch, false);
      if (end !== -1) {
        take(i, end, "string");
        continue;
      }
    } else if (isIdentStart(ch) || ch === ":") {
      let end = i + 1;
      while (end < code.length && (isIdentPart(code[end]) || ":.-".includes(code[end]))) end += 1;
      let probe = end;
      while (probe < code.length && (code[probe] === " " || code[probe] === "\t")) probe += 1;
      if (code[probe] === "=") {
        take(i, end, "attr");
        continue;
      }
      i = end;
      continue;
    }
    i += 1;
  }
  return out + escapeHtml(code.slice(plain));
}

function highlightMarkdown(code: string): string {
  return code
    .split(/\r\n|\r|\n/)
    .map((line) => {
      if (/^\s*#{1,6}\s+/.test(line)) return wrap("keyword", line);
      if (/^\s*[-*+]\s+\[[ xX]\]/.test(line)) return wrap("attr", line);
      if (/^\s*>/.test(line)) return wrap("comment", line);
      let out = "", plain = 0, i = 0;
      while (i < line.length) {
        if (line[i] === "`") {
          const close = line.indexOf("`", i + 1);
          if (close !== -1) {
            out += escapeHtml(line.slice(plain, i)) + wrap("string", line.slice(i, close + 1));
            i = plain = close + 1;
            continue;
          }
        } else if (line.startsWith("**", i)) {
          const close = line.indexOf("**", i + 2);
          if (close > i + 2 && !line.slice(i + 2, close).includes("*")) {
            out += escapeHtml(line.slice(plain, i)) + wrap("keyword", line.slice(i, close + 2));
            i = plain = close + 2;
            continue;
          }
        }
        i += 1;
      }
      return out + escapeHtml(line.slice(plain));
    })
    .join("\n");
}

function highlightTokens(code: string, spec: LangSpec): string {
  const src = spec.cfg ? code.replace(/\r\n?/g, "\n") : code;
  let out = "", plain = 0, i = 0, lineStart = true;
  const take = (start: number, end: number, kind: string) => {
    if (start > plain) out += escapeHtml(src.slice(plain, start));
    out += wrap(kind, src.slice(start, end));
    i = plain = end;
    lineStart = false;
  };
  const lineEnd = (from: number) => {
    const nl = src.indexOf("\n", from);
    return nl === -1 ? src.length : nl;
  };

  while (i < src.length) {
    const ch = src[i];
    if (ch === "\n") {
      lineStart = true;
      i += 1;
      continue;
    }
    if (spec.cfg && lineStart) {
      let ws = i;
      while (ws < src.length && (src[ws] === " " || src[ws] === "\t")) ws += 1;
      if (src[ws] === "-" && src[ws + 1] === " ") ws += 2;
      if (src[ws] === "[") {
        const end = lineEnd(ws);
        if (src.slice(ws, end).trimEnd().endsWith("]")) {
          take(ws, end, "tag");
          continue;
        }
      }
      if (isIdentPart(src[ws])) {
        let keyEnd = ws;
        while (keyEnd < src.length && (isIdentPart(src[keyEnd]) || src[keyEnd] === "-" || src[keyEnd] === ".")) keyEnd += 1;
        let sep = keyEnd;
        while (sep < src.length && (src[sep] === " " || src[sep] === "\t")) sep += 1;
        if (src[sep] === ":" || src[sep] === "=") {
          take(ws, keyEnd, "attr");
          continue;
        }
      }
      lineStart = false;
    }
    if (spec.slash && src.startsWith("//", i)) {
      take(i, lineEnd(i + 2), "comment");
      continue;
    }
    if (spec.slash && src.startsWith("/*", i)) {
      const close = src.indexOf("*/", i + 2);
      take(i, close === -1 ? src.length : close + 2, "comment");
      continue;
    }
    if (spec.hash && ch === "#" && (!spec.cfg || i === 0 || " \t\n".includes(src[i - 1]))) {
      take(i, lineEnd(i + 1), "comment");
      continue;
    }
    if (spec.dash && src.startsWith("--", i)) {
      take(i, lineEnd(i + 2), "comment");
      continue;
    }
    if (ch === '"' || (!spec.json && ch === "'") || (spec.backtick && ch === "`")) {
      const end = scanStringEnd(src, i, ch, true);
      if (end === -1) {
        if (i > plain) out += escapeHtml(src.slice(plain, i));
        return out + (spec.json ? escapeHtml(src.slice(i)) : wrap("string", src.slice(i)));
      }
      if (spec.json) {
        let probe = end;
        while (probe < src.length && /\s/.test(src[probe])) probe += 1;
        if (src[probe] === ":") {
          take(i, end, "attr");
          continue;
        }
      }
      take(i, end, "string");
      continue;
    }
    if (isDigit(ch) || ((spec.json || spec.cfg) && ch === "-" && isDigit(src[i + 1]))) {
      let end = i + (ch === "-" ? 1 : 0);
      while (end < src.length && isDigit(src[end])) end += 1;
      if (src[end] === "." && isDigit(src[end + 1])) {
        end += 1;
        while (end < src.length && isDigit(src[end])) end += 1;
      }
      take(i, end, "number");
      continue;
    }
    if (isIdentStart(ch)) {
      let end = i + 1;
      while (end < src.length && isIdentPart(src[end])) end += 1;
      const token = src.slice(i, end);
      if (spec.kw.has(spec.ci || spec.cfg ? token.toLowerCase() : token)) {
        take(i, end, "keyword");
        continue;
      }
      i = end;
      continue;
    }
    i += 1;
  }
  return out + escapeHtml(src.slice(plain));
}

export function highlightCode(code: string, lang?: string): string {
  const canonical = ALIASES[(lang ?? "").trim().toLowerCase().split(/\s+/)[0] ?? ""] ?? "";
  if (canonical === "diff") return highlightDiff(code);
  if (canonical === "markup") return highlightMarkup(code);
  if (canonical === "md") return highlightMarkdown(code);
  const spec = SPECS[canonical];
  return spec ? highlightTokens(code, spec) : escapeHtml(code);
}
