/**
 * Pure, CSP-safe syntax highlighter for `sbxenv.yaml`.
 *
 * Produces per-line token spans styled solely via static CSS classes in
 * `YamlEditor.css` (zero inline `style` attributes), with first-class
 * highlighting for `${{ env.* }}` expressions, escaped `$${{ ... }}`
 * literals, and `$SBX_*` lifecycle variables.
 */

export type YamlTokenKind =
  | "plain"
  | "comment"
  | "key"
  | "punct"
  | "string"
  | "number"
  | "bool"
  | "null"
  | "expr"
  | "expr-escaped"
  | "envvar";

export interface YamlToken {
  kind: YamlTokenKind;
  text: string;
}

const NUMBER_RE = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/;
const BOOL_RE = /^(?:true|false)$/i;
const NULL_RE = /^(?:null|~)$/i;
const INTERP_RE = /(\$\$\{\{[^}]*\}\}|\$\{\{[^}]*\}\}|\$SBX_[A-Z_]+|%SBX_[A-Z_]+%)/g;

function pushWithExpressions(out: YamlToken[], text: string, baseKind: YamlTokenKind): void {
  if (!text) return;
  INTERP_RE.lastIndex = 0;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = INTERP_RE.exec(text)) !== null) {
    if (match.index > last) {
      out.push({ kind: baseKind, text: text.slice(last, match.index) });
    }
    const token = match[0];
    if (token.startsWith("$${{")) {
      out.push({ kind: "expr-escaped", text: token });
    } else if (token.startsWith("${{")) {
      out.push({ kind: "expr", text: token });
    } else {
      out.push({ kind: "envvar", text: token });
    }
    last = match.index + token.length;
  }
  if (last < text.length) {
    out.push({ kind: baseKind, text: text.slice(last) });
  }
}

/** Find the index of an unquoted `#` comment marker on a single YAML line. */
function findCommentStart(line: string, startFrom: number): number {
  let quote: '"' | "'" | null = null;
  for (let i = startFrom; i < line.length; i += 1) {
    const ch = line[i];
    if (quote === '"') {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === '"') quote = null;
    } else if (quote === "'") {
      if (ch === "'" && line[i + 1] === "'") {
        i += 1;
        continue;
      }
      if (ch === "'") quote = null;
    } else {
      if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
        return i;
      }
    }
  }
  return -1;
}

/** Find the `:` separating a mapping key from its value on a YAML line. */
function findMappingColon(line: string, startFrom: number): number {
  let quote: '"' | "'" | null = null;
  let depth = 0;
  for (let i = startFrom; i < line.length; i += 1) {
    const ch = line[i];
    if (quote === '"') {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === '"') quote = null;
    } else if (quote === "'") {
      if (ch === "'" && line[i + 1] === "'") {
        i += 1;
        continue;
      }
      if (ch === "'") quote = null;
    } else {
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === "[" || ch === "{") depth += 1;
      else if (ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
      else if (ch === ":" && depth === 0 && (i + 1 === line.length || /\s/.test(line[i + 1]))) {
        return i;
      }
    }
  }
  return -1;
}

function tokenizeScalar(out: YamlToken[], raw: string): void {
  const leading = /^\s*/.exec(raw)?.[0] ?? "";
  const trailing = /\s*$/.exec(raw.slice(leading.length))?.[0] ?? "";
  const core = raw.slice(leading.length, raw.length - trailing.length);
  if (leading) out.push({ kind: "plain", text: leading });
  if (!core) {
    if (trailing) out.push({ kind: "plain", text: trailing });
    return;
  }

  // Flow sequence or mapping on one line (e.g. `[a, b]` or `{ path: ./app, clone: true }`)
  if (
    (core.startsWith("[") && core.endsWith("]")) ||
    (core.startsWith("{") && core.endsWith("}"))
  ) {
    tokenizeFlow(out, core);
  } else if (
    (core.startsWith('"') && core.endsWith('"') && core.length >= 2) ||
    (core.startsWith("'") && core.endsWith("'") && core.length >= 2)
  ) {
    pushWithExpressions(out, core, "string");
  } else if (core === "|" || core === ">" || core === "|-" || core === ">-" || core === "|+" || core === ">+") {
    out.push({ kind: "punct", text: core });
  } else if (BOOL_RE.test(core)) {
    out.push({ kind: "bool", text: core });
  } else if (NULL_RE.test(core)) {
    out.push({ kind: "null", text: core });
  } else if (NUMBER_RE.test(core)) {
    out.push({ kind: "number", text: core });
  } else {
    pushWithExpressions(out, core, "string");
  }

  if (trailing) out.push({ kind: "plain", text: trailing });
}

function tokenizeFlow(out: YamlToken[], text: string): void {
  let i = 0;
  let buf = "";
  const flush = () => {
    if (!buf) return;
    const colon = findMappingColon(buf, 0);
    if (colon !== -1) {
      out.push({ kind: "key", text: buf.slice(0, colon) });
      out.push({ kind: "punct", text: ":" });
      tokenizeScalar(out, buf.slice(colon + 1));
    } else {
      tokenizeScalar(out, buf);
    }
    buf = "";
  };

  let quote: '"' | "'" | null = null;
  while (i < text.length) {
    const ch = text[i];
    if (quote) {
      buf += ch;
      if (quote === '"' && ch === "\\" && i + 1 < text.length) {
        buf += text[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
      i += 1;
      continue;
    }
    if (ch === "[" || ch === "]" || ch === "{" || ch === "}" || ch === ",") {
      flush();
      out.push({ kind: "punct", text: ch });
      i += 1;
      continue;
    }
    buf += ch;
    i += 1;
  }
  flush();
}

export function tokenizeYamlLine(line: string): YamlToken[] {
  if (!line) return [];
  const tokens: YamlToken[] = [];
  const indentMatch = /^\s*/.exec(line);
  let pos = indentMatch ? indentMatch[0].length : 0;
  if (pos > 0) {
    tokens.push({ kind: "plain", text: line.slice(0, pos) });
  }
  if (pos >= line.length) return tokens;

  if (line[pos] === "#") {
    tokens.push({ kind: "comment", text: line.slice(pos) });
    return tokens;
  }

  if (line.slice(pos) === "---" || line.slice(pos) === "...") {
    tokens.push({ kind: "punct", text: line.slice(pos) });
    return tokens;
  }

  // Handle sequence item prefix (`- ` or bare `-`)
  if (line[pos] === "-" && (pos + 1 === line.length || /\s/.test(line[pos + 1]))) {
    tokens.push({ kind: "punct", text: "-" });
    pos += 1;
    const afterDash = /^\s*/.exec(line.slice(pos))?.[0] ?? "";
    if (afterDash) {
      tokens.push({ kind: "plain", text: afterDash });
      pos += afterDash.length;
    }
    if (pos >= line.length) return tokens;
    if (line[pos] === "#") {
      tokens.push({ kind: "comment", text: line.slice(pos) });
      return tokens;
    }
  }

  const commentIndex = findCommentStart(line, pos);
  const codeEnd = commentIndex === -1 ? line.length : commentIndex;
  const codeSegment = line.slice(pos, codeEnd);
  const colonRel = findMappingColon(codeSegment, 0);

  if (colonRel !== -1) {
    const keyPart = codeSegment.slice(0, colonRel);
    const valPart = codeSegment.slice(colonRel + 1);
    tokens.push({ kind: "key", text: keyPart });
    tokens.push({ kind: "punct", text: ":" });
    tokenizeScalar(tokens, valPart);
  } else {
    tokenizeScalar(tokens, codeSegment);
  }

  if (commentIndex !== -1) {
    tokens.push({ kind: "comment", text: line.slice(commentIndex) });
  }
  return tokens;
}

export function tokenizeYaml(source: string): YamlToken[][] {
  return source.split("\n").map(tokenizeYamlLine);
}
