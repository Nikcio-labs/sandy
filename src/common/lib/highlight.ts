function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function wrap(kind: string, text: string): string {
  return `<span class="hl-${kind}">${escapeHtml(text)}</span>`;
}

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z0-9_]/.test(char);
}

function scanStringEnd(
  code: string,
  start: number,
  quote: string,
  escaped: boolean,
): number {
  let index = start + 1;
  while (index < code.length) {
    const char = code[index];
    if (escaped && char === "\\" && index + 1 < code.length) {
      index += 2;
      continue;
    }
    index += 1;
    if (char === quote) return index;
  }
  return -1;
}

const JS_KEYWORDS = new Set([
  "async", "await", "break", "case", "catch", "class", "const", "continue", "default",
  "delete", "do", "else", "enum", "export", "extends", "false", "finally", "for",
  "from", "function", "if", "import", "in", "instanceof", "interface", "let", "new",
  "null", "of", "return", "static", "super", "switch", "this", "throw", "true", "try",
  "type", "typeof", "undefined", "var", "void", "while", "yield", "as", "satisfies",
]);

const RUST_KEYWORDS = new Set([
  "as", "async", "await", "break", "const", "continue", "crate", "dyn", "else", "enum",
  "extern", "false", "fn", "for", "if", "impl", "in", "let", "loop", "match", "mod",
  "move", "mut", "pub", "ref", "return", "Self", "self", "static", "struct", "super",
  "trait", "true", "type", "unsafe", "use", "where", "while",
]);

const PY_KEYWORDS = new Set([
  "and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del",
  "elif", "else", "except", "False", "finally", "for", "from", "global", "if", "import",
  "in", "is", "lambda", "None", "nonlocal", "not", "or", "pass", "raise", "return",
  "True", "try", "while", "with", "yield",
]);

const GO_KEYWORDS = new Set([
  "break", "case", "chan", "const", "continue", "default", "defer", "else", "fallthrough",
  "false", "for", "func", "go", "goto", "if", "import", "interface", "map", "nil",
  "package", "range", "return", "select", "struct", "switch", "true", "type", "var",
]);

const C_LIKE_KEYWORDS = new Set([
  "auto", "bool", "break", "case", "catch", "char", "class", "const", "continue",
  "default", "delete", "do", "double", "else", "enum", "explicit", "extern", "false",
  "final", "float", "for", "if", "implements", "import", "in", "int", "interface",
  "internal", "long", "namespace", "new", "null", "nullptr", "override", "package",
  "private", "protected", "public", "readonly", "return", "short", "signed", "sizeof",
  "static", "string", "struct", "switch", "template", "this", "throw", "true", "try",
  "typedef", "typename", "unsigned", "using", "var", "virtual", "void", "while",
]);

const SH_KEYWORDS = new Set([
  "case", "do", "done", "elif", "else", "esac", "export", "fi", "for", "function",
  "if", "in", "local", "readonly", "return", "set", "then", "unset", "until", "while",
]);

const SQL_KEYWORDS = new Set([
  "add", "all", "alter", "and", "as", "asc", "between", "by", "case", "create",
  "default", "delete", "desc", "distinct", "drop", "else", "end", "exists", "false",
  "from", "group", "having", "in", "index", "inner", "insert", "into", "is", "join",
  "left", "like", "limit", "not", "null", "offset", "on", "or", "order", "outer",
  "primary", "right", "select", "set", "table", "then", "true", "union", "unique",
  "update", "values", "when", "where",
]);

function normalizeLang(lang?: string): string {
  const raw = (lang ?? "").trim().toLowerCase().split(/\s+/)[0] ?? "";
  switch (raw) {
    case "diff":
    case "patch":
      return "diff";
    case "js":
    case "mjs":
    case "cjs":
    case "jsx":
    case "ts":
    case "mts":
    case "cts":
    case "tsx":
    case "javascript":
    case "typescript":
      return "js";
    case "rs":
    case "rust":
      return "rust";
    case "py":
    case "python":
      return "python";
    case "go":
    case "golang":
      return "go";
    case "c":
    case "h":
    case "cc":
    case "cpp":
    case "cxx":
    case "hpp":
    case "java":
    case "cs":
    case "csharp":
      return "c";
    case "sh":
    case "bash":
    case "zsh":
    case "shell":
      return "sh";
    case "json":
    case "jsonc":
      return "json";
    case "yaml":
    case "yml":
    case "toml":
      return "config";
    case "html":
    case "xml":
    case "svg":
      return "markup";
    case "css":
    case "scss":
    case "less":
      return "css";
    case "sql":
      return "sql";
    case "md":
    case "markdown":
      return "md";
    default:
      return "";
  }
}

function splitHighlightLines(code: string): string[] {
  return code.split(/\r\n|\r|\n/);
}

function highlightDiff(code: string): string {
  return splitHighlightLines(code)
    .map((line) => {
      if (line.startsWith("@@")) return wrap("diff-hunk", line);
      if (
        line.startsWith("diff --git") ||
        line.startsWith("index ") ||
        line.startsWith("--- ") ||
        line.startsWith("+++ ")
      ) {
        return wrap("diff-meta", line);
      }
      if (line.startsWith("+")) return wrap("diff-add", line);
      if (line.startsWith("-")) return wrap("diff-del", line);
      return escapeHtml(line);
    })
    .join("\n");
}

function highlightMarkup(code: string): string {
  let out = "";
  let plainStart = 0;
  let index = 0;
  const flush = (end: number) => {
    if (end > plainStart) out += escapeHtml(code.slice(plainStart, end));
  };
  while (index < code.length) {
    if (code.startsWith("<!--", index)) {
      const close = code.indexOf("-->", index + 4);
      const end = close === -1 ? code.length : close + 3;
      flush(index);
      out += wrap("comment", code.slice(index, end));
      index = end;
      plainStart = end;
      continue;
    }
    const char = code[index];
    if (
      char === "<" &&
      (/[A-Za-z]/.test(code[index + 1] ?? "") ||
        (code[index + 1] === "/" && /[A-Za-z]/.test(code[index + 2] ?? "")))
    ) {
      let end = index + (code[index + 1] === "/" ? 2 : 1);
      while (end < code.length && /[\w:-]/.test(code[end])) end += 1;
      flush(index);
      out += wrap("tag", code.slice(index, end));
      index = end;
      plainStart = end;
      continue;
    }
    if (char === '"' || char === "'") {
      const end = scanStringEnd(code, index, char, false);
      if (end !== -1) {
        flush(index);
        out += wrap("string", code.slice(index, end));
        index = end;
        plainStart = end;
        continue;
      }
      index += 1;
      continue;
    }
    if (/[A-Za-z_:]/.test(char)) {
      let end = index + 1;
      while (end < code.length && /[\w:.-]/.test(code[end])) end += 1;
      const word = code.slice(index, end);
      let probe = end;
      while (probe < code.length && /\s/.test(code[probe])) probe += 1;
      if (code[probe] === "=") {
        flush(index);
        out += wrap("attr", word);
        index = end;
        plainStart = end;
        continue;
      }
      index = end;
      continue;
    }
    index += 1;
  }
  flush(code.length);
  return out;
}

function highlightConfig(code: string): string {
  return splitHighlightLines(code)
    .map((line) => {
      const commentIndex = line.search(/(?:^|\s)#/);
      const content = commentIndex >= 0 ? line.slice(0, commentIndex) : line;
      const comment = commentIndex >= 0 ? line.slice(commentIndex) : "";
      let out = "";
      let index = 0;
      let plainStart = 0;
      const flush = (end: number) => {
        if (end > plainStart) out += escapeHtml(content.slice(plainStart, end));
      };
      const leading = /^\s*/.exec(content)?.[0] ?? "";
      index = leading.length;
      if (content[index] === "[") {
        const close = content.indexOf("]", index + 1);
        if (close !== -1) {
          out += escapeHtml(leading) + wrap("keyword", content.slice(index, close + 1));
          index = close + 1;
          plainStart = index;
        }
      } else {
        let end = index;
        while (end < content.length && /[\w.-]/.test(content[end])) end += 1;
        let separator = end;
        while (separator < content.length && /\s/.test(content[separator])) separator += 1;
        if (end > index && (content[separator] === ":" || content[separator] === "=")) {
          out +=
            escapeHtml(leading) +
            wrap("attr", content.slice(index, end)) +
            escapeHtml(content.slice(end, separator + 1));
          index = separator + 1;
          plainStart = index;
        }
      }
      while (index < content.length) {
        const char = content[index];
        if (char === '"' || char === "'") {
          const end = scanStringEnd(content, index, char, true);
          if (end !== -1) {
            flush(index);
            out += wrap("string", content.slice(index, end));
            index = end;
            plainStart = end;
            continue;
          }
          flush(index);
          out += escapeHtml(content.slice(index));
          index = content.length;
          plainStart = index;
          break;
        }
        if (/[A-Za-z_]/.test(char)) {
          let end = index + 1;
          while (end < content.length && /[A-Za-z0-9_]/.test(content[end])) end += 1;
          const word = content.slice(index, end);
          if (word === "true" || word === "false" || word === "null") {
            flush(index);
            out += wrap("keyword", word);
            index = end;
            plainStart = end;
            continue;
          }
          index = end;
          continue;
        }
        if (
          /[0-9]/.test(char) ||
          (char === "-" && /[0-9]/.test(content[index + 1] ?? ""))
        ) {
          let end = index + (char === "-" ? 1 : 0);
          while (end < content.length && /[0-9]/.test(content[end])) end += 1;
          if (content[end] === "." && /[0-9]/.test(content[end + 1] ?? "")) {
            end += 1;
            while (end < content.length && /[0-9]/.test(content[end])) end += 1;
          }
          flush(index);
          out += wrap("number", content.slice(index, end));
          index = end;
          plainStart = end;
          continue;
        }
        index += 1;
      }
      flush(content.length);
      return comment ? `${out}${wrap("comment", comment)}` : out;
    })
    .join("\n");
}

function highlightMarkdownLine(line: string): string {
  if (/^#{1,6}\s/.test(line)) return wrap("keyword", line);
  if (/^\s*[-*+]\s+\[[ xX]\]/.test(line)) return wrap("attr", line);
  if (/^\s*>/.test(line)) return wrap("comment", line);
  let out = "";
  let index = 0;
  let plainStart = 0;
  const flush = (end: number) => {
    if (end > plainStart) out += escapeHtml(line.slice(plainStart, end));
  };
  while (index < line.length) {
    if (line[index] === "`") {
      const close = line.indexOf("`", index + 1);
      if (close !== -1) {
        flush(index);
        out += wrap("string", line.slice(index, close + 1));
        index = close + 1;
        plainStart = index;
        continue;
      }
      index += 1;
      continue;
    }
    if (line.startsWith("**", index)) {
      let close = index + 2;
      while (close < line.length && line[close] !== "*") close += 1;
      if (close > index + 2 && line.startsWith("**", close)) {
        const end = close + 2;
        flush(index);
        out += wrap("keyword", line.slice(index, end));
        index = end;
        plainStart = end;
        continue;
      }
      index += 2;
      continue;
    }
    index += 1;
  }
  flush(line.length);
  return out;
}

function highlightMarkdown(code: string): string {
  return splitHighlightLines(code).map(highlightMarkdownLine).join("\n");
}

function tokenize(
  code: string,
  options: {
    keywords: Set<string>;
    hashComments?: boolean;
    slashComments?: boolean;
    dashComments?: boolean;
    caseInsensitive?: boolean;
    backticks?: boolean;
  },
): string {
  let out = "";
  let plainStart = 0;
  let index = 0;
  const flush = (end: number) => {
    if (end > plainStart) out += escapeHtml(code.slice(plainStart, end));
  };
  while (index < code.length) {
    const char = code[index];
    if (options.slashComments && code.startsWith("//", index)) {
      const newline = code.indexOf("\n", index + 2);
      const end = newline === -1 ? code.length : newline;
      flush(index);
      out += wrap("comment", code.slice(index, end));
      index = end;
      plainStart = end;
      continue;
    }
    if (options.slashComments && code.startsWith("/*", index)) {
      const close = code.indexOf("*/", index + 2);
      const end = close === -1 ? code.length : close + 2;
      flush(index);
      out += wrap("comment", code.slice(index, end));
      index = end;
      plainStart = end;
      continue;
    }
    if (options.hashComments && char === "#") {
      const newline = code.indexOf("\n", index + 1);
      const end = newline === -1 ? code.length : newline;
      flush(index);
      out += wrap("comment", code.slice(index, end));
      index = end;
      plainStart = end;
      continue;
    }
    if (options.dashComments && code.startsWith("--", index)) {
      const newline = code.indexOf("\n", index + 2);
      const end = newline === -1 ? code.length : newline;
      flush(index);
      out += wrap("comment", code.slice(index, end));
      index = end;
      plainStart = end;
      continue;
    }
    if (
      char === '"' ||
      char === "'" ||
      (options.backticks && char === "`")
    ) {
      const end = scanStringEnd(code, index, char, true);
      if (end !== -1) {
        flush(index);
        out += wrap("string", code.slice(index, end));
        index = end;
        plainStart = end;
        continue;
      }
      flush(index);
      out += wrap("string", code.slice(index));
      index = code.length;
      plainStart = index;
      break;
    }
    if (/[0-9]/.test(char)) {
      let end = index + 1;
      while (end < code.length && /[0-9]/.test(code[end])) end += 1;
      if (code[end] === "." && /[0-9]/.test(code[end + 1] ?? "")) {
        end += 1;
        while (end < code.length && /[0-9]/.test(code[end])) end += 1;
      }
      flush(index);
      out += wrap("number", code.slice(index, end));
      index = end;
      plainStart = end;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      let end = index + 1;
      while (end < code.length && /[A-Za-z0-9_]/.test(code[end])) end += 1;
      const token = code.slice(index, end);
      const lookup = options.caseInsensitive ? token.toLowerCase() : token;
      if (options.keywords.has(lookup)) {
        flush(index);
        out += wrap("keyword", token);
        index = end;
        plainStart = end;
        continue;
      }
      index = end;
      continue;
    }
    index += 1;
  }
  flush(code.length);
  return out;
}

function highlightJson(code: string): string {
  let out = "";
  let plainStart = 0;
  let index = 0;
  const flush = (end: number) => {
    if (end > plainStart) out += escapeHtml(code.slice(plainStart, end));
  };
  while (index < code.length) {
    const char = code[index];
    if (char === '"') {
      const end = scanStringEnd(code, index, '"', true);
      if (end === -1) {
        flush(index);
        out += escapeHtml(code.slice(index));
        index = code.length;
        plainStart = index;
        break;
      }
      let probe = end;
      while (probe < code.length && /\s/.test(code[probe])) probe += 1;
      if (code[probe] === ":") {
        flush(index);
        out += wrap("attr", code.slice(index, end)) + escapeHtml(code.slice(end, probe + 1));
        index = probe + 1;
        plainStart = index;
        continue;
      }
      flush(index);
      out += wrap("string", code.slice(index, end));
      index = end;
      plainStart = end;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      let end = index + 1;
      while (end < code.length && isWordChar(code[end])) end += 1;
      const word = code.slice(index, end);
      if (word === "true" || word === "false" || word === "null") {
        flush(index);
        out += wrap("keyword", word);
        index = end;
        plainStart = end;
        continue;
      }
      index = end;
      continue;
    }
    if (
      /[0-9]/.test(char) ||
      (char === "-" && /[0-9]/.test(code[index + 1] ?? ""))
    ) {
      let end = index + (char === "-" ? 1 : 0);
      while (end < code.length && /[0-9]/.test(code[end])) end += 1;
      if (code[end] === "." && /[0-9]/.test(code[end + 1] ?? "")) {
        end += 1;
        while (end < code.length && /[0-9]/.test(code[end])) end += 1;
      }
      flush(index);
      out += wrap("number", code.slice(index, end));
      index = end;
      plainStart = end;
      continue;
    }
    index += 1;
  }
  flush(code.length);
  return out;
}

export function highlightCode(code: string, lang?: string): string {
  const normalized = normalizeLang(lang);
  switch (normalized) {
    case "diff":
      return highlightDiff(code);
    case "js":
      return tokenize(code, { keywords: JS_KEYWORDS, slashComments: true, backticks: true });
    case "rust":
      return tokenize(code, { keywords: RUST_KEYWORDS, slashComments: true });
    case "python":
      return tokenize(code, { keywords: PY_KEYWORDS, hashComments: true });
    case "go":
      return tokenize(code, { keywords: GO_KEYWORDS, slashComments: true, backticks: true });
    case "c":
      return tokenize(code, { keywords: C_LIKE_KEYWORDS, slashComments: true });
    case "sh":
      return tokenize(code, { keywords: SH_KEYWORDS, hashComments: true, backticks: true });
    case "json":
      return highlightJson(code);
    case "config":
      return highlightConfig(code);
    case "markup":
      return highlightMarkup(code);
    case "css":
      return tokenize(code, {
        keywords: new Set(["important", "from", "to", "media", "supports", "keyframes"]),
        slashComments: true,
      });
    case "sql":
      return tokenize(code, { keywords: SQL_KEYWORDS, dashComments: true, caseInsensitive: true });
    case "md":
      return highlightMarkdown(code);
    default:
      return escapeHtml(code);
  }
}
