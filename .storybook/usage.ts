import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";

export type UsageEntry = {
  file: string;
  area: string;
  areaLabel: string;
};

export type TokenUsage = {
  files: UsageEntry[];
  aliases: string[];
};

export type SymbolUsage = {
  files: UsageEntry[];
};

export type UsageReport = {
  tokens: Record<string, TokenUsage>;
  components: Record<string, SymbolUsage>;
  icons: Record<string, UsageEntry[]>;
  classes: Record<string, UsageEntry[]>;
};

export const STORY_CLASS_SELECTORS = [
  ".btn",
  ".btn.primary",
  ".btn.ink",
  ".btn.danger",
  ".btn.small",
  ".iconbtn",
  ".textbtn",
  ".badge",
  ".badge.accent",
  ".badge.green",
  ".badge.danger",
  ".badge.pill",
  ".banner",
  ".statusline",
  ".spinner",
  ".progress-track",
  ".skeleton",
] as const;

const IGNORED_ICON_STRING_ATTRS = new Set([
  "className",
  "id",
  "aria-label",
  "aria-labelledby",
  "aria-describedby",
  "placeholder",
  "title",
  "type",
  "role",
  "href",
  "htmlFor",
  "data-testid",
  "target",
  "rel",
  "autoComplete",
]);

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

function walkFiles(dir: string, rootDir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, rootDir, out);
    } else if (entry.isFile()) {
      out.push(toPosix(relative(rootDir, full)));
    }
  }
  return out;
}

function isAppFile(file: string): boolean {
  if (file.startsWith("src/test/")) return false;
  if (/\.(test|stories)\.[^/]+$/.test(file)) return false;
  return true;
}

function classifyArea(file: string): { area: string; areaLabel: string } {
  const featureMatch = /^src\/features\/([^/]+)\//.exec(file);
  if (featureMatch) {
    const name = featureMatch[1];
    return { area: `feature:${name}`, areaLabel: name };
  }
  if (/^src\/(?:app\/|App\.tsx$|main\.tsx$)/.test(file)) {
    return { area: "app", areaLabel: "app" };
  }
  if (file.startsWith("src/common/")) {
    return { area: "common", areaLabel: "common" };
  }
  if (file.startsWith("src/styles/")) {
    return { area: "styles", areaLabel: "styles" };
  }
  if (file.startsWith("src/domain/")) {
    return { area: "domain", areaLabel: "domain" };
  }
  return { area: "other", areaLabel: "other" };
}

function toEntry(file: string): UsageEntry {
  const { area, areaLabel } = classifyArea(file);
  return { file, area, areaLabel };
}

function entriesFromFiles(files: Set<string>): UsageEntry[] {
  return [...files].sort().map(toEntry);
}

/**
 * Strips comments while preserving string and template literals.
 * Single/double quotes reset on unescaped newlines so apostrophes in JSX text
 * (e.g. "Don't") cannot swallow subsequent code.
 */
function stripComments(source: string, mode: "css" | "ts"): string {
  let out = "";
  let i = 0;
  const len = source.length;
  let quote: "'" | '"' | "`" | null = null;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (quote !== null) {
      out += ch;
      if (ch === "\\" && i + 1 < len) {
        out += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote || (ch === "\n" && quote !== "`")) {
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === "'" || ch === '"' || (mode === "ts" && ch === "`")) {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") out += "\n";
        i += 1;
      }
      i += 2;
      out += " ";
      continue;
    }

    if (mode === "ts" && ch === "/" && next === "/") {
      i += 2;
      while (i < len && source[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function readBalancedBraces(source: string, openIndex: number): number {
  let depth = 0;
  let i = openIndex;
  let quote: "'" | '"' | "`" | null = null;

  while (i < source.length) {
    const ch = source[i];
    if (quote !== null) {
      if (ch === "\\" && i + 1 < source.length) {
        i += 2;
        continue;
      }
      if (ch === quote || (ch === "\n" && quote !== "`")) {
        quote = null;
      }
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return -1;
}

function resolveRelativeModule(fromFile: string, specifier: string, knownFiles: Set<string>): string | null {
  if (!specifier.startsWith(".")) return null;
  const clean = specifier.split(/[?#]/)[0];
  const base = posix.normalize(posix.join(posix.dirname(fromFile), clean));
  const candidates = [base, `${base}.tsx`, `${base}.ts`, `${base}/index.tsx`, `${base}/index.ts`];
  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) return candidate;
  }
  return null;
}

function collectTokens(
  rootDir: string,
  appFiles: string[],
  contents: Map<string, string>,
): Record<string, TokenUsage> {
  const themePath = "src/styles/theme.css";
  const themeFull = join(rootDir, themePath);
  const tokens: Record<string, { files: Set<string>; aliases: Set<string> }> = {};

  if (!existsSync(themeFull)) return {};
  const themeCss = stripComments(readFileSync(themeFull, "utf8"), "css");

  for (const match of themeCss.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g)) {
    const name = match[1];
    if (!tokens[name]) tokens[name] = { files: new Set(), aliases: new Set() };
  }

  for (const match of themeCss.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g)) {
    const declaring = match[1];
    const value = match[2];
    for (const ref of value.matchAll(/var\(\s*(--[\w-]+)/g)) {
      const target = ref[1];
      if (target !== declaring && tokens[target]) {
        tokens[target].aliases.add(declaring);
      }
    }
  }

  for (const file of appFiles) {
    if (file === themePath) continue;
    if (!/\.(css|ts|tsx)$/.test(file)) continue;
    const text = contents.get(file);
    if (!text) continue;
    for (const ref of text.matchAll(/var\(\s*(--[\w-]+)/g)) {
      const target = ref[1];
      if (tokens[target]) tokens[target].files.add(file);
    }
  }

  const report: Record<string, TokenUsage> = {};
  for (const name of Object.keys(tokens).sort()) {
    report[name] = {
      files: entriesFromFiles(tokens[name].files),
      aliases: [...tokens[name].aliases].sort(),
    };
  }
  return report;
}

function extractValueExports(source: string): string[] {
  const exports = new Set<string>();

  if (/\bexport\s+default\b/.test(source)) {
    exports.add("default");
  }

  for (const match of source.matchAll(
    /\bexport\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g,
  )) {
    exports.add(match[1]);
  }

  for (const match of source.matchAll(/\bexport\s+(type\s+)?\{([^}]*)\}(?:\s*from\s*["'][^"']+["'])?/g)) {
    if (match[1]) continue;
    for (const raw of match[2].split(",")) {
      const part = raw.trim();
      if (!part || part.startsWith("type ")) continue;
      const asMatch = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(part);
      exports.add(asMatch ? asMatch[2] : part);
    }
  }

  return [...exports].sort();
}

function collectComponents(
  appFiles: string[],
  knownFiles: Set<string>,
  contents: Map<string, string>,
): Record<string, SymbolUsage> {
  const componentFiles = appFiles.filter(
    (file) => /^src\/common\/components\/[^/]+\.(ts|tsx)$/.test(file),
  );
  const componentSet = new Set(componentFiles);
  const exportsByFile = new Map<string, string[]>();
  const usageMap = new Map<string, Set<string>>();

  for (const file of componentFiles) {
    const source = contents.get(file) ?? "";
    const names = extractValueExports(source);
    exportsByFile.set(file, names);
    for (const name of names) {
      usageMap.set(`${file}#${name}`, new Set());
    }
  }

  const record = (target: string, symbol: string, importer: string) => {
    const key = `${target}#${symbol}`;
    const existing = usageMap.get(key);
    if (existing) existing.add(importer);
  };

  const recordAll = (target: string, importer: string) => {
    const names = exportsByFile.get(target) ?? [];
    for (const name of names) {
      record(target, name, importer);
    }
  };

  const statementRe =
    /\b(import|export)\s+(type\s+)?([\s\S]*?)\s+from\s*["']([^"']+)["']/g;

  for (const file of appFiles) {
    if (!/\.(ts|tsx)$/.test(file)) continue;
    const source = contents.get(file);
    if (!source) continue;

    for (const match of source.matchAll(statementRe)) {
      const kind = match[1];
      const isTypeOnly = Boolean(match[2]);
      const clause = match[3].trim();
      const specifier = match[4];

      if (isTypeOnly) continue;
      if (!specifier.startsWith(".")) continue;

      const target = resolveRelativeModule(file, specifier, knownFiles);
      if (!target || target === file || !componentSet.has(target)) continue;

      if (kind === "export") {
        if (clause === "*" || clause.startsWith("* as ")) {
          recordAll(target, file);
          continue;
        }
        const braced = /^\{([\s\S]*)\}$/.exec(clause);
        if (braced) {
          for (const raw of braced[1].split(",")) {
            const part = raw.trim();
            if (!part || part.startsWith("type ")) continue;
            const asMatch = /^([A-Za-z_$][\w$]*)\s+as\s+[A-Za-z_$][\w$]*$/.exec(part);
            const imported = asMatch ? asMatch[1] : part;
            record(target, imported, file);
          }
        }
        continue;
      }

      const nsMatch = /^\*\s+as\s+[A-Za-z_$][\w$]*$/.exec(clause);
      if (nsMatch) {
        recordAll(target, file);
        continue;
      }

      const braceStart = clause.indexOf("{");
      if (braceStart === -1) {
        if (/^[A-Za-z_$][\w$]*$/.test(clause)) {
          record(target, "default", file);
        }
        continue;
      }

      const beforeBrace = clause.slice(0, braceStart).trim().replace(/,\s*$/, "");
      if (beforeBrace && /^[A-Za-z_$][\w$]*$/.test(beforeBrace)) {
        record(target, "default", file);
      }

      const braceEnd = clause.lastIndexOf("}");
      if (braceEnd > braceStart) {
        const inner = clause.slice(braceStart + 1, braceEnd);
        for (const raw of inner.split(",")) {
          const part = raw.trim();
          if (!part || part.startsWith("type ")) continue;
          const asMatch = /^([A-Za-z_$][\w$]*)\s+as\s+[A-Za-z_$][\w$]*$/.exec(part);
          const imported = asMatch ? asMatch[1] : part;
          record(target, imported, file);
        }
      }
    }
  }

  const report: Record<string, SymbolUsage> = {};
  for (const key of [...usageMap.keys()].sort()) {
    report[key] = { files: entriesFromFiles(usageMap.get(key) ?? new Set()) };
  }
  return report;
}

function extractIconNames(iconSource: string): string[] {
  const anchor = /\bconst\s+paths\s*=\s*\{/.exec(iconSource);
  if (!anchor) return [];
  const start = anchor.index + anchor[0].length;
  const names: string[] = [];

  let i = start;
  let depth = 1;
  let expectingKey = true;
  let quote: "'" | '"' | "`" | null = null;

  while (i < iconSource.length && depth > 0) {
    const ch = iconSource[i];

    if (quote !== null) {
      if (ch === "\\" && i + 1 < iconSource.length) {
        i += 2;
        continue;
      }
      if (ch === quote || (ch === "\n" && quote !== "`")) {
        quote = null;
      }
      i += 1;
      continue;
    }

    if (depth === 1 && expectingKey) {
      if (/\s/.test(ch)) {
        i += 1;
        continue;
      }
      if (ch === "}") {
        break;
      }
      const keyMatch = /^(?:"([\w-]+)"|'([\w-]+)'|([A-Za-z_$][\w$-]*))\s*:/.exec(
        iconSource.slice(i),
      );
      if (keyMatch) {
        const name = keyMatch[1] ?? keyMatch[2] ?? keyMatch[3];
        names.push(name);
        i += keyMatch[0].length;
        expectingKey = false;
        continue;
      }
    }

    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === "{" || ch === "(" || ch === "[") {
      depth += 1;
    } else if (ch === "}" || ch === ")" || ch === "]") {
      depth -= 1;
      if (depth === 0) break;
    } else if (ch === "," && depth === 1) {
      expectingKey = true;
    }
    i += 1;
  }

  return names;
}

function isPureLiteralExpression(expr: string): boolean {
  const withoutStrings = expr.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, " ");
  return /^[\s?:&|()]+$/.test(withoutStrings);
}

function extractStringLiteralsForIcons(source: string, knownIcons: Set<string>): string[] {
  const hits: string[] = [];
  const re = /(?:\b([A-Za-z][\w-]*)\s*=\s*)?(?:"([\w-]+)"|'([\w-]+)')/g;
  for (const match of source.matchAll(re)) {
    const attr = match[1];
    const value = match[2] ?? match[3];
    if (attr && IGNORED_ICON_STRING_ATTRS.has(attr)) continue;
    if (knownIcons.has(value)) hits.push(value);
  }
  return hits;
}

function collectIcons(
  appFiles: string[],
  knownFiles: Set<string>,
  contents: Map<string, string>,
): Record<string, UsageEntry[]> {
  const iconFile = "src/common/components/Icon.tsx";
  const iconSource = contents.get(iconFile);
  if (!iconSource) return {};

  const iconNames = extractIconNames(iconSource);
  const knownIcons = new Set(iconNames);
  const usageMap = new Map<string, Set<string>>();
  for (const name of iconNames) usageMap.set(name, new Set());

  const importRe = /\bimport\s+(type\s+)?([\s\S]*?)\s+from\s*["']([^"']+)["']/g;

  for (const file of appFiles) {
    if (file === iconFile || !/\.(ts|tsx)$/.test(file)) continue;
    const source = contents.get(file);
    if (!source) continue;

    let importsIcon = false;
    let importsIconName = false;

    for (const match of source.matchAll(importRe)) {
      const isTypeOnly = Boolean(match[1]);
      const clause = match[2];
      const target = resolveRelativeModule(file, match[3], knownFiles);
      if (target !== iconFile) continue;
      if (isTypeOnly) {
        if (/\bIconName\b/.test(clause)) importsIconName = true;
      } else {
        importsIcon = true;
        if (/\bIconName\b/.test(clause)) importsIconName = true;
      }
    }

    if (!importsIcon && !importsIconName) continue;

    let needsBroadScan = importsIconName;

    if (importsIcon) {
      for (const tagMatch of source.matchAll(/<Icon\b/g)) {
        const tagStart = tagMatch.index;
        let cursor = tagStart + tagMatch[0].length;
        let nameAttrFound = false;

        while (cursor < source.length) {
          const ch = source[cursor];
          if (ch === ">") break;
          if (ch === "/" && source[cursor + 1] === ">") break;
          if (ch === "{") {
            const end = readBalancedBraces(source, cursor);
            if (end === -1) break;
            cursor = end + 1;
            continue;
          }
          const nameMatch = /^\s+name\s*=\s*/.exec(source.slice(cursor));
          if (nameMatch) {
            nameAttrFound = true;
            cursor += nameMatch[0].length;
            const valueCh = source[cursor];
            if (valueCh === '"' || valueCh === "'") {
              const close = source.indexOf(valueCh, cursor + 1);
              if (close !== -1) {
                const value = source.slice(cursor + 1, close);
                if (knownIcons.has(value)) usageMap.get(value)?.add(file);
                cursor = close + 1;
              }
            } else if (valueCh === "{") {
              const end = readBalancedBraces(source, cursor);
              if (end !== -1) {
                const expr = source.slice(cursor + 1, end);
                for (const lit of expr.matchAll(/"([\w-]+)"|'([\w-]+)'/g)) {
                  const value = lit[1] ?? lit[2];
                  if (knownIcons.has(value)) usageMap.get(value)?.add(file);
                }
                if (!isPureLiteralExpression(expr)) {
                  needsBroadScan = true;
                }
                cursor = end + 1;
              }
            }
            continue;
          }
          cursor += 1;
        }

        if (!nameAttrFound) {
          needsBroadScan = true;
        }
      }
    }

    if (needsBroadScan) {
      for (const value of extractStringLiteralsForIcons(source, knownIcons)) {
        usageMap.get(value)?.add(file);
      }
    }
  }

  const report: Record<string, UsageEntry[]> = {};
  for (const name of iconNames) {
    report[name] = entriesFromFiles(usageMap.get(name) ?? new Set());
  }
  return report;
}

function extractClassNameExpressions(source: string): string[] {
  const expressions: string[] = [];
  for (const match of source.matchAll(/\bclassName\s*=\s*/g)) {
    const start = match.index + match[0].length;
    const ch = source[start];
    if (ch === '"' || ch === "'") {
      const end = source.indexOf(ch, start + 1);
      if (end !== -1) expressions.push(source.slice(start + 1, end));
    } else if (ch === "{") {
      const end = readBalancedBraces(source, start);
      if (end !== -1) expressions.push(source.slice(start + 1, end));
    }
  }
  return expressions;
}

function hasClassToken(text: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^\\w-])${escaped}(?:$|[^\\w-])`).test(text);
}

function collectClasses(
  appFiles: string[],
  contents: Map<string, string>,
): Record<string, UsageEntry[]> {
  const usageMap = new Map<string, Set<string>>();
  for (const selector of STORY_CLASS_SELECTORS) {
    usageMap.set(selector, new Set());
  }

  const parsed = STORY_CLASS_SELECTORS.map((selector) => ({
    selector,
    tokens: selector.slice(1).split("."),
  }));

  for (const file of appFiles) {
    if (!/\.(ts|tsx)$/.test(file)) continue;
    const source = contents.get(file);
    if (!source) continue;

    const classExprs = extractClassNameExpressions(source);
    const multiClassLiterals: string[] = [];
    for (const match of source.matchAll(/["'`]([a-z][a-z0-9-]*(?:\s+[a-z][a-z0-9-]*)+)["'`]/g)) {
      multiClassLiterals.push(match[1]);
    }

    for (const { selector, tokens } of parsed) {
      if (selector === ".banner") {
        if (file === "src/common/components/ErrorBanner.tsx") continue;
        const matched = classExprs.some(
          (expr) => hasClassToken(expr, "banner") && !hasClassToken(expr, "error"),
        );
        if (matched) usageMap.get(selector)?.add(file);
        continue;
      }

      const exprHit = classExprs.some((expr) => tokens.every((tok) => hasClassToken(expr, tok)));
      if (exprHit) {
        usageMap.get(selector)?.add(file);
        continue;
      }

      if (tokens.length > 1) {
        const literalHit = multiClassLiterals.some((lit) => {
          const parts = lit.split(/\s+/);
          return tokens.every((tok) => parts.includes(tok));
        });
        if (literalHit) usageMap.get(selector)?.add(file);
      }
    }
  }

  const report: Record<string, UsageEntry[]> = {};
  for (const selector of STORY_CLASS_SELECTORS) {
    report[selector] = entriesFromFiles(usageMap.get(selector) ?? new Set());
  }
  return report;
}

export function collectUsage(rootDir: string): UsageReport {
  const allSrcFiles = walkFiles(join(rootDir, "src"), rootDir).sort();
  const appFiles = allSrcFiles.filter(isAppFile);
  const knownFiles = new Set(appFiles);
  const contents = new Map<string, string>();

  for (const file of appFiles) {
    if (/\.(css|ts|tsx)$/.test(file)) {
      const mode = file.endsWith(".css") ? "css" : "ts";
      const raw = readFileSync(join(rootDir, file), "utf8");
      contents.set(file, stripComments(raw, mode));
    }
  }

  return {
    tokens: collectTokens(rootDir, appFiles, contents),
    components: collectComponents(appFiles, knownFiles, contents),
    icons: collectIcons(appFiles, knownFiles, contents),
    classes: collectClasses(appFiles, contents),
  };
}
