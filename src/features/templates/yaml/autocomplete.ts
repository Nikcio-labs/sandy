/**
 * Schema-driven autocomplete & cursor field inspector for `sbxenv.yaml`.
 *
 * Determines the exact YAML path at the cursor by scanning indentation frames,
 * then resolves allowed keys, enum/boolean/preset values, `${{ env.* }}`
 * expressions (including live declared `args`), and `$SBX_*` lifecycle variables.
 */

import type { DeclaredArg } from "./analyze";
import {
  BUILTIN_AGENTS,
  LIFECYCLE_ENV_VARS,
  SBXENV_JSON_SCHEMA,
  describeSchemaType,
  derefSchema,
  pickObjectSchema,
  resolveSchemaAtPath,
  type JsonSchemaNode,
  type PathSegment,
} from "./schema";

export type CompletionKind = "key" | "value" | "enum" | "expr" | "envvar" | "snippet";

export interface CompletionItem {
  label: string;
  kind: CompletionKind;
  detail?: string;
  description?: string;
  insertText: string;
  /** Cursor offset from the start of `insertText` after insertion (defaults to end). */
  cursorOffset?: number;
  required?: boolean;
}

export interface CompletionResult {
  items: CompletionItem[];
  replaceFrom: number;
  replaceTo: number;
  trigger: "key" | "value" | "expr" | "envvar";
}

export interface CursorFieldInfo {
  pathLabel: string;
  typeLabel?: string;
  defaultLabel?: string;
  description?: string;
  required?: boolean;
}

interface IndentFrame {
  indent: number;
  key: string | null;
  isArrayItem: boolean;
}

interface LineMeta {
  indent: number;
  isSeqItem: boolean;
  key: string | null;
  hasColon: boolean;
  keyIndent: number;
  isBlankOrComment: boolean;
}

function parseLineMeta(line: string): LineMeta {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) {
    return {
      indent: line.length - line.trimStart().length,
      isSeqItem: false,
      key: null,
      hasColon: false,
      keyIndent: 0,
      isBlankOrComment: true,
    };
  }
  const leading = line.length - line.trimStart().length;
  let rest = line.slice(leading);
  let isSeqItem = false;
  let keyIndent = leading;

  if (rest.startsWith("-") && (rest.length === 1 || /\s/.test(rest[1]))) {
    isSeqItem = true;
    const afterDash = rest.slice(1);
    const spacesAfterDash = afterDash.length - afterDash.trimStart().length;
    rest = afterDash.trimStart();
    keyIndent = leading + 1 + spacesAfterDash;
  }

  const colonIdx = findKeyColon(rest);
  if (colonIdx !== -1) {
    const rawKey = rest.slice(0, colonIdx).trim();
    const unquoted =
      (rawKey.startsWith('"') && rawKey.endsWith('"')) ||
      (rawKey.startsWith("'") && rawKey.endsWith("'"))
        ? rawKey.slice(1, -1)
        : rawKey;
    return {
      indent: leading,
      isSeqItem,
      key: unquoted,
      hasColon: true,
      keyIndent,
      isBlankOrComment: false,
    };
  }

  return {
    indent: leading,
    isSeqItem,
    key: null,
    hasColon: false,
    keyIndent,
    isBlankOrComment: false,
  };
}

function findKeyColon(segment: string): number {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < segment.length; i += 1) {
    const ch = segment[i];
    if (quote) {
      if (quote === '"' && ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ":" && (i + 1 === segment.length || /\s/.test(segment[i + 1]))) {
      return i;
    }
  }
  return -1;
}

/**
 * Compute the YAML path of the container holding `lineIndex` at `targetIndent`,
 * plus the set of sibling keys already defined in that mapping.
 */
function resolveContainerContext(
  lines: readonly string[],
  lineIndex: number,
  targetIndent: number,
  currentLineIsSeqItem: boolean,
): { path: PathSegment[]; siblingKeys: Set<string> } {
  const stack: IndentFrame[] = [];

  for (let i = 0; i < lineIndex; i += 1) {
    const meta = parseLineMeta(lines[i]);
    if (meta.isBlankOrComment) continue;

    while (stack.length > 0 && stack[stack.length - 1].indent >= meta.indent) {
      stack.pop();
    }

    if (meta.isSeqItem) {
      stack.push({ indent: meta.indent, key: null, isArrayItem: true });
      if (meta.hasColon && meta.key !== null) {
        stack.push({ indent: meta.keyIndent, key: meta.key, isArrayItem: false });
      }
    } else if (meta.hasColon && meta.key !== null) {
      stack.push({ indent: meta.indent, key: meta.key, isArrayItem: false });
    }
  }

  // Pop frames that are at or deeper than the cursor's indentation.
  while (stack.length > 0 && stack[stack.length - 1].indent >= targetIndent) {
    stack.pop();
  }

  const path: PathSegment[] = [];
  for (const frame of stack) {
    if (frame.isArrayItem) {
      path.push(0);
    } else if (frame.key !== null) {
      path.push(frame.key);
    }
  }
  if (currentLineIsSeqItem) {
    path.push(0);
  }

  // Collect sibling keys in the same mapping block (above and below `lineIndex`).
  const siblingKeys = new Set<string>();
  const parentIndent = stack.length > 0 ? stack[stack.length - 1].indent : -1;
  const siblingIndent = currentLineIsSeqItem ? targetIndent + 2 : targetIndent;

  for (let i = lineIndex - 1; i >= 0; i -= 1) {
    const meta = parseLineMeta(lines[i]);
    if (meta.isBlankOrComment) continue;
    if (meta.isSeqItem && meta.indent < siblingIndent) {
      if (meta.hasColon && meta.key && meta.keyIndent === siblingIndent) {
        siblingKeys.add(meta.key);
      }
      break;
    }
    if (meta.indent <= parentIndent) break;
    if (!meta.isSeqItem && meta.hasColon && meta.key && meta.indent === siblingIndent) {
      siblingKeys.add(meta.key);
    }
  }
  for (let i = lineIndex + 1; i < lines.length; i += 1) {
    const meta = parseLineMeta(lines[i]);
    if (meta.isBlankOrComment) continue;
    if (meta.indent <= parentIndent) break;
    if (meta.isSeqItem && meta.indent <= siblingIndent) break;
    if (!meta.isSeqItem && meta.hasColon && meta.key && meta.indent === siblingIndent) {
      siblingKeys.add(meta.key);
    }
  }

  return { path, siblingKeys };
}

function getLineInfoAtOffset(source: string, offset: number) {
  const safeOffset = Math.max(0, Math.min(offset, source.length));
  const lines = source.split("\n");
  let running = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const lineStart = running;
    const lineEnd = running + lines[i].length;
    if (safeOffset <= lineEnd || i === lines.length - 1) {
      return {
        lines,
        lineIndex: i,
        lineText: lines[i],
        lineStart,
        col: safeOffset - lineStart,
      };
    }
    running = lineEnd + 1;
  }
  return { lines, lineIndex: 0, lineText: "", lineStart: 0, col: 0 };
}

/**
 * End column (exclusive) of the scalar starting at `startCol`. Accepting a
 * completion must replace the whole token, otherwise a caret inside the token
 * duplicates the text after it (`agent: cla|ude` -> `agent: claudeude`).
 * Quoted scalars consume through the closing quote (or line end when unclosed),
 * and plain scalars stop at whitespace so a trailing ` # comment` survives.
 * An `${{ ... }}` value is one token despite its spaces, so it consumes through
 * its closing braces.
 */
function valueTokenEnd(lineText: string, startCol: number): number {
  if (lineText.startsWith("${{", startCol)) {
    const closeIdx = lineText.indexOf("}}", startCol + 3);
    if (closeIdx !== -1) return closeIdx + 2;
  }
  const quote = lineText[startCol];
  let i = startCol;
  if (quote === '"' || quote === "'") {
    i += 1;
    while (i < lineText.length) {
      if (quote === '"' && lineText[i] === "\\") {
        i += 2;
        continue;
      }
      if (lineText[i] === quote) return i + 1;
      i += 1;
    }
    return lineText.length;
  }
  while (i < lineText.length && !/\s/.test(lineText[i])) i += 1;
  return i;
}

/** Build a smart key completion snippet depending on the property's schema type. */
function buildKeyCompletion(
  key: string,
  rawProp: JsonSchemaNode,
  required: boolean,
  indentSpaces: number,
): CompletionItem {
  const prop = derefSchema(rawProp);
  const pad = " ".repeat(indentSpaces + 2);
  let insertText = `${key}: `;

  if (key === "schemaVersion") {
    insertText = 'schemaVersion: "1"';
  } else if (prop.type === "array" || (Array.isArray(prop.type) && prop.type.includes("array"))) {
    const itemSchema = prop.items ? derefSchema(prop.items) : null;
    const firstRequired = itemSchema?.required?.[0];
    if (firstRequired) {
      insertText = `${key}:\n${pad}- ${firstRequired}: `;
    } else {
      insertText = `${key}:\n${pad}- `;
    }
  } else if (prop.type === "object" && !prop.oneOf) {
    insertText = `${key}:\n${pad}`;
  } else if (prop.const !== undefined) {
    insertText = `${key}: ${JSON.stringify(prop.const)}`;
  }

  return {
    label: key,
    kind: "key",
    detail: describeSchemaType(prop),
    description: prop.description,
    insertText,
    required,
  };
}

/** Suggest domain-specific preset values for known `sbxenv.yaml` paths. */
function domainValueCompletions(path: readonly PathSegment[], declaredArgs: readonly DeclaredArg[]): CompletionItem[] {
  const joined = path.map((s) => (typeof s === "number" ? "[]" : s)).join(".");
  const items: CompletionItem[] = [];

  if (joined === "agent") {
    for (const agent of BUILTIN_AGENTS) {
      items.push({
        label: agent.name,
        kind: "value",
        detail: "built-in agent",
        description: agent.description,
        insertText: agent.name,
      });
    }
    return items;
  }

  if (joined === "sandboxOptions.memory") {
    for (const preset of ["2g", "4g", "8g", "16g", "512m"]) {
      items.push({
        label: preset,
        kind: "value",
        detail: "memory preset",
        description: `Allocate ${preset.toUpperCase()} memory to the sandbox`,
        insertText: preset,
      });
    }
  } else if (joined === "sandboxOptions.cpus") {
    for (const [val, desc] of [
      ["0", "Host default CPUs"],
      ["2", "2 vCPUs"],
      ["4", "4 vCPUs"],
      ["8", "8 vCPUs"],
    ]) {
      items.push({ label: val, kind: "value", detail: "integer", description: desc, insertText: val });
    }
  } else if (joined === "lifecycle.initialize.[].timeout" || joined === "lifecycle.postCreate.[].timeout" || joined === "lifecycle.preRemove.[].timeout") {
    for (const dur of ["30s", "90s", "3m", "5m", "10m"]) {
      items.push({
        label: dur,
        kind: "value",
        detail: "duration",
        description: `Maximum runtime of ${dur}`,
        insertText: dur,
      });
    }
  } else if (/^secrets\.[^.]+\.refresh$/.test(joined)) {
    for (const [val, desc] of [
      ["on-demand", "Resolve whenever the credential is needed"],
      ["15m", "Refresh every 15 minutes"],
      ["55m", "Refresh every 55 minutes"],
      ["1h", "Refresh every hour"],
    ]) {
      items.push({ label: val, kind: "value", detail: "policy", description: desc, insertText: val });
    }
  } else if (joined === "workspace" || joined === "workspace.path") {
    items.push(
      {
        label: "./",
        kind: "snippet",
        detail: "relative path",
        description: "Directory relative to this sbxenv.yaml file",
        insertText: "./",
      },
      {
        label: "${{ env.projectDir }}",
        kind: "expr",
        detail: "directory expr",
        description: "Absolute path to the project directory",
        insertText: "${{ env.projectDir }}",
      },
      {
        label: "${{ env.fileDir }}",
        kind: "expr",
        detail: "directory expr",
        description: "Absolute path to the directory containing this file",
        insertText: "${{ env.fileDir }}",
      },
    );
  } else if (joined === "kits.[]") {
    items.push(
      {
        label: "docker.io/sbx/",
        kind: "snippet",
        detail: "OCI kit",
        description: "Published Docker Hub sandbox kit",
        insertText: "docker.io/sbx/",
      },
      {
        label: "git+https://github.com/",
        kind: "snippet",
        detail: "Git kit",
        description: "Git-hosted kit (pin with #ref=<commit>&dir=<path>)",
        insertText: "git+https://github.com/",
      },
      {
        label: "./kits/",
        kind: "snippet",
        detail: "Local kit",
        description: "Local kit directory relative to this environment file",
        insertText: "./kits/",
      },
      {
        label: "source: (with args)",
        kind: "snippet",
        detail: "kit object",
        description: "Kit reference with custom argument values",
        insertText: "source: \n    args:\n      ",
        cursorOffset: "source: ".length,
      },
    );
  }

  // Offer declared `${{ env.args.* }}` expressions on any non-args scalar value.
  if (path[0] !== "args" && declaredArgs.length > 0 && joined !== "schemaVersion") {
    for (const arg of declaredArgs) {
      items.push({
        label: `\${{ env.args.${arg.name} }}`,
        kind: "expr",
        detail: arg.required ? "required arg" : `default: ${arg.defaultValue ?? ""}`,
        description: arg.description || `Reference declared argument "${arg.name}"`,
        insertText: `\${{ env.args.${arg.name} }}`,
      });
    }
  }

  return items;
}

export function getYamlCompletions(
  source: string,
  cursorOffset: number,
  declaredArgs: readonly DeclaredArg[] = [],
): CompletionResult | null {
  const { lines, lineIndex, lineText, lineStart, col } = getLineInfoAtOffset(source, cursorOffset);
  const beforeCursor = lineText.slice(0, col);

  // Ignore inside comments
  if (/^\s*#/.test(beforeCursor)) return null;

  // 1. Inside `${{ ...` template expression?
  const exprMatch = /\$\{\{([^}]*)$/.exec(beforeCursor);
  if (exprMatch) {
    // Check that it's not escaped `$${{`
    const openPos = exprMatch.index;
    const isEscaped = openPos > 0 && beforeCursor[openPos - 1] === "$";
    if (!isEscaped) {
      const leadingIndent = lineText.length - lineText.trimStart().length;
      const container = resolveContainerContext(lines, lineIndex, leadingIndent, false);
      if (container.path[0] === "args") return null;

      const typed = exprMatch[1].trimStart().toLowerCase();
      const replaceFrom = lineStart + openPos;
      // Replace through the first closing `}}` at or after the caret so completing
      // mid-expression does not duplicate the remainder, while text after it
      // (`/sub`, ` # note`) is preserved.
      const closeIdx = lineText.indexOf("}}", col);
      const replaceTo =
        closeIdx === -1
          ? lineStart + Math.max(col, lineText.trimEnd().length)
          : lineStart + closeIdx + 2;

      const candidates: CompletionItem[] = [
        {
          label: "env.projectDir",
          kind: "expr",
          detail: "host path",
          description: "Absolute path to your project directory",
          insertText: "${{ env.projectDir }}",
        },
        {
          label: "env.fileDir",
          kind: "expr",
          detail: "host path",
          description: "Absolute path to the directory containing this environment file",
          insertText: "${{ env.fileDir }}",
        },
        ...declaredArgs.map(
          (arg): CompletionItem => ({
            label: `env.args.${arg.name}`,
            kind: "expr",
            detail: arg.required ? "required" : `default: ${arg.defaultValue ?? ""}`,
            description: arg.description || `Declared argument "${arg.name}"`,
            insertText: `\${{ env.args.${arg.name} }}`,
          }),
        ),
      ];

      const filtered = typed
        ? candidates.filter((c) => c.label.toLowerCase().includes(typed))
        : candidates;
      return filtered.length ? { items: filtered, replaceFrom, replaceTo, trigger: "expr" } : null;
    }
  }

  const leadingIndent = lineText.length - lineText.trimStart().length;
  const trimmedBefore = beforeCursor.trimStart();
  const isSeqLine = trimmedBefore === "-" || trimmedBefore.startsWith("- ");

  // 2. Inside `lifecycle.*.command` typing `$SBX...`?
  const envVarMatch = /\$([A-Za-z_]*)$/.exec(beforeCursor);
  if (envVarMatch) {
    const container = resolveContainerContext(lines, lineIndex, leadingIndent, isSeqLine);
    if (container.path[0] === "lifecycle") {
      const needle = envVarMatch[1].toLowerCase();
      const replaceFrom = lineStart + envVarMatch.index;
      const items = LIFECYCLE_ENV_VARS.filter((v) => v.name.toLowerCase().includes(needle)).map(
        (v): CompletionItem => ({
          label: `$${v.name}`,
          kind: "envvar",
          detail: "lifecycle env",
          description: v.description,
          insertText: `$${v.name}`,
        }),
      );
      if (items.length) {
        // Consume the rest of the variable name so `$SBX_SAN|D_NAME` completes
        // to `$SBX_SANDBOX_NAME` instead of appending a duplicate tail.
        let endCol = col;
        while (endCol < lineText.length && /[A-Za-z0-9_]/.test(lineText[endCol])) {
          endCol += 1;
        }
        return { items, replaceFrom, replaceTo: lineStart + endCol, trigger: "envvar" };
      }
    }
  }

  // 3. Determine whether cursor is in VALUE position (after `key: `) or KEY position.
  const withoutDash = isSeqLine ? trimmedBefore.replace(/^-\s*/, "") : trimmedBefore;
  const colonIdx = findKeyColon(withoutDash);

  if (colonIdx !== -1) {
    // VALUE position for `key`
    const key = withoutDash.slice(0, colonIdx).trim();
    const afterColon = withoutDash.slice(colonIdx + 1);
    const valPrefix = afterColon.trimStart();
    const valueStartCol = col - valPrefix.length;
    const replaceFrom = cursorOffset - valPrefix.length;

    const { path } = resolveContainerContext(lines, lineIndex, leadingIndent, isSeqLine);
    const valuePath: PathSegment[] = [...path, key];
    const schema = resolveSchemaAtPath(valuePath);
    if (!schema) return null;

    const candidates: CompletionItem[] = [];
    if (schema.const !== undefined) {
      const text = typeof schema.const === "string" ? JSON.stringify(schema.const) : String(schema.const);
      candidates.push({
        label: text,
        kind: "enum",
        detail: "required value",
        description: schema.description,
        insertText: text,
      });
    }
    if (schema.enum) {
      for (const option of schema.enum) {
        const text = String(option);
        candidates.push({
          label: text,
          kind: "enum",
          detail: option === schema.default ? "default" : "enum",
          description: schema.description,
          insertText: text,
        });
      }
    }
    if (schema.type === "boolean") {
      candidates.push(
        {
          label: "true",
          kind: "enum",
          detail: schema.default === true ? "default" : "boolean",
          description: schema.description,
          insertText: "true",
        },
        {
          label: "false",
          kind: "enum",
          detail: schema.default === false ? "default" : "boolean",
          description: schema.description,
          insertText: "false",
        },
      );
    }

    candidates.push(...domainValueCompletions(valuePath, declaredArgs));

    // Deduplicate by label
    const seen = new Set<string>();
    const unique = candidates.filter((item) => {
      if (seen.has(item.label)) return false;
      seen.add(item.label);
      return true;
    });

    const needle = valPrefix.replace(/^["']/, "").toLowerCase();
    const filtered = needle
      ? unique.filter((item) => item.label.toLowerCase().includes(needle))
      : unique;

    return filtered.length
      ? {
          items: filtered,
          replaceFrom,
          replaceTo: lineStart + valueTokenEnd(lineText, valueStartCol),
          trigger: "value",
        }
      : null;
  }

  // 4. KEY position (or array item value position like `kits:\n  - ...`)
  // Key snippets already carry their `: ` separator (and sometimes a value), and
  // extending a key range would leave the original colon behind. Decline unless
  // the caret sits at a word boundary instead of rewriting the token under it.
  if (col < lineText.length && !/[\s#]/.test(lineText[col])) return null;

  const keyPrefix = withoutDash;
  const replaceFrom = cursorOffset - keyPrefix.length;
  const { path, siblingKeys } = resolveContainerContext(lines, lineIndex, leadingIndent, isSeqLine);
  const containerSchema = resolveSchemaAtPath(path);
  if (!containerSchema) return null;

  const candidates: CompletionItem[] = [];

  // Array of scalar/union items (e.g., `kits:\n  - `)
  if (isSeqLine) {
    candidates.push(...domainValueCompletions(path, declaredArgs));
  }

  const objectSchema = pickObjectSchema(containerSchema);
  if (objectSchema?.properties) {
    const requiredSet = new Set(objectSchema.required ?? []);
    const keyIndent = isSeqLine ? leadingIndent + 2 : leadingIndent;
    for (const [propName, propSchema] of Object.entries(objectSchema.properties)) {
      if (siblingKeys.has(propName) && propName !== keyPrefix) continue;
      candidates.push(buildKeyCompletion(propName, propSchema, requiredSet.has(propName), keyIndent));
    }
  }

  const needle = keyPrefix.toLowerCase();
  const filtered = needle
    ? candidates.filter((item) => item.label.toLowerCase().includes(needle))
    : candidates;

  // Sort required keys first, then prefix matches, then alphabetical.
  filtered.sort((a, b) => {
    if (Boolean(a.required) !== Boolean(b.required)) return a.required ? -1 : 1;
    const aStarts = needle ? a.label.toLowerCase().startsWith(needle) : false;
    const bStarts = needle ? b.label.toLowerCase().startsWith(needle) : false;
    if (aStarts !== bStarts) return aStarts ? -1 : 1;
    return 0;
  });

  return filtered.length
    ? { items: filtered, replaceFrom, replaceTo: cursorOffset, trigger: "key" }
    : null;
}

/**
 * Inspect the schema field at the cursor for the live Field Inspector footer bar.
 */
export function getCursorFieldInfo(source: string, cursorOffset: number): CursorFieldInfo | null {
  const { lines, lineIndex, lineText } = getLineInfoAtOffset(source, cursorOffset);
  const meta = parseLineMeta(lineText);

  if (meta.isBlankOrComment) {
    const indent = lineText.length - lineText.trimStart().length;
    const { path } = resolveContainerContext(lines, lineIndex, indent, false);
    if (path.length === 0) {
      return {
        pathLabel: "sbxenv.yaml",
        typeLabel: "schemaVersion 1",
        description: SBXENV_JSON_SCHEMA.description,
      };
    }
    const schema = resolveSchemaAtPath(path);
    return formatFieldInfo(path, schema);
  }

  const { path } = resolveContainerContext(lines, lineIndex, meta.indent, meta.isSeqItem);
  const fullPath: PathSegment[] = meta.key ? [...path, meta.key] : path;
  const schema = resolveSchemaAtPath(fullPath);
  if (!schema) return null;

  const parentSchema = fullPath.length > 0 ? resolveSchemaAtPath(fullPath.slice(0, -1)) : null;
  const parentObj = parentSchema ? pickObjectSchema(parentSchema) : null;
  const lastSeg = fullPath[fullPath.length - 1];
  const required =
    typeof lastSeg === "string" && Boolean(parentObj?.required?.includes(lastSeg));

  return formatFieldInfo(fullPath, schema, required);
}

function formatFieldInfo(
  path: readonly PathSegment[],
  schema: JsonSchemaNode | null,
  required = false,
): CursorFieldInfo | null {
  if (!schema) return null;
  const pathLabel =
    path.length === 0
      ? "sbxenv.yaml"
      : path
          .map((seg, i) => (typeof seg === "number" ? "[]" : i === 0 ? seg : `.${seg}`))
          .join("");
  return {
    pathLabel,
    typeLabel: describeSchemaType(schema),
    defaultLabel: schema.default !== undefined ? JSON.stringify(schema.default) : undefined,
    description: schema.description,
    required,
  };
}
