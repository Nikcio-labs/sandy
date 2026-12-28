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

function highlightDiff(code: string): string {
  return code
    .split("\n")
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
  return code.replace(
    /(<!--[\s\S]*?-->)|(<\/?[A-Za-z][\w:-]*)|("[^"]*"|'[^']*')|([A-Za-z_:][\w:.-]*(?=\s*=))/g,
    (match, comment: string, tag: string, str: string, attr: string) => {
      if (comment) return wrap("comment", comment);
      if (tag) return wrap("tag", tag);
      if (str) return wrap("string", str);
      if (attr) return wrap("attr", attr);
      return escapeHtml(match);
    },
  );
}

function highlightConfig(code: string): string {
  return code
    .split("\n")
    .map((line) => {
      const commentIndex = line.search(/(?:^|\s)#/);
      const content = commentIndex >= 0 ? line.slice(0, commentIndex) : line;
      const comment = commentIndex >= 0 ? line.slice(commentIndex) : "";
      const highlighted = content.replace(
        /^(\s*)(\[[^\]]+\])|^(\s*)([\w.-]+)(\s*[:=])|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(true|false|null)\b|\b(-?\d+(?:\.\d+)?)\b/g,
        (
          match,
          s1: string,
          section: string,
          s2: string,
          key: string,
          sep: string,
          str: string,
          bool: string,
          num: string,
        ) => {
          if (section) return `${escapeHtml(s1)}${wrap("keyword", section)}`;
          if (key) return `${escapeHtml(s2)}${wrap("attr", key)}${escapeHtml(sep)}`;
          if (str) return wrap("string", str);
          if (bool) return wrap("keyword", bool);
          if (num) return wrap("number", num);
          return escapeHtml(match);
        },
      );
      return comment ? `${highlighted}${wrap("comment", comment)}` : highlighted;
    })
    .join("\n");
}

function highlightMarkdown(code: string): string {
  return code
    .split("\n")
    .map((line) => {
      if (/^#{1,6}\s/.test(line)) return wrap("keyword", line);
      if (/^\s*[-*+]\s+\[[ xX]\]/.test(line)) return wrap("attr", line);
      if (/^\s*>/.test(line)) return wrap("comment", line);
      return line.replace(/(`[^`]*`|\*\*[^*]+\*\*)/g, (token) =>
        token.startsWith("`") ? wrap("string", token) : wrap("keyword", token),
      );
    })
    .join("\n");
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
  const parts: string[] = [];
  if (options.slashComments) parts.push("\\/\\*[^]*?\\*\\/|\\/\\/[^\\n]*");
  if (options.hashComments) parts.push("#[^\\n]*");
  if (options.dashComments) parts.push("--[^\\n]*");
  parts.push('"(?:\\\\.|[^"\\\\])*"');
  parts.push("'(?:\\\\.|[^'\\\\])*'");
  if (options.backticks) parts.push("`(?:\\\\.|[^`\\\\])*`");
  parts.push("\\b\\d+(?:\\.\\d+)?\\b");
  parts.push("\\b[A-Za-z_][A-Za-z0-9_]*\\b");
  const pattern = new RegExp(parts.join("|"), "g");
  let last = 0;
  let result = "";
  for (const match of code.matchAll(pattern)) {
    const index = match.index;
    const token = match[0];
    if (index > last) result += escapeHtml(code.slice(last, index));
    last = index + token.length;
    if (
      (options.slashComments && (token.startsWith("//") || token.startsWith("/*"))) ||
      (options.hashComments && token.startsWith("#")) ||
      (options.dashComments && token.startsWith("--"))
    ) {
      result += wrap("comment", token);
    } else if (
      token.startsWith('"') ||
      token.startsWith("'") ||
      (options.backticks && token.startsWith("`"))
    ) {
      result += wrap("string", token);
    } else if (/^\d/.test(token)) {
      result += wrap("number", token);
    } else {
      const lookup = options.caseInsensitive ? token.toLowerCase() : token;
      if (options.keywords.has(lookup)) {
        result += wrap("keyword", token);
      } else {
        result += escapeHtml(token);
      }
    }
  }
  if (last < code.length) result += escapeHtml(code.slice(last));
  return result;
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
      return code.replace(
        /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|\b(-?\d+(?:\.\d+)?)\b/g,
        (match, str: string, colon: string, literal: string, num: string) => {
          if (str && colon) return `${wrap("attr", str)}${escapeHtml(colon)}`;
          if (str) return wrap("string", str);
          if (literal) return wrap("keyword", literal);
          if (num) return wrap("number", num);
          return escapeHtml(match);
        },
      );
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
