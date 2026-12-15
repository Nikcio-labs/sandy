/**
 * Specialized `sbxenv.yaml` analyzer: parses YAML with source line/column
 * ranges, validates against the Draft 2020-12 schema and Docker Sandboxes
 * domain rules, provides one-click quick-fixes, and extracts a live summary
 * for the Template Inspector overview.
 */

import {
  LineCounter,
  YAMLMap,
  isMap,
  isPair,
  isScalar,
  isSeq,
  parseDocument,
  type Node,
  type Pair,
  type Scalar,
} from "yaml";
import { SBXENV_JSON_SCHEMA, derefSchema, type JsonSchemaNode } from "./schema";

export type DiagnosticSeverity = "error" | "warning" | "info";

export interface DiagnosticQuickFix {
  label: string;
  apply: (source: string) => string;
}

export interface YamlDiagnostic {
  id: string;
  severity: DiagnosticSeverity;
  message: string;
  line: number;
  col: number;
  from: number;
  to: number;
  path?: string;
  fix?: DiagnosticQuickFix;
}

export interface DeclaredArg {
  name: string;
  description?: string;
  defaultValue?: string;
  required: boolean;
  enumValues?: string[];
  line: number;
}

export interface LiveWorkspaceSummary {
  path: string;
  target: string;
  readOnly: boolean;
}

export interface LivePortSummary {
  sandbox: number;
  host?: number;
  protocol?: string;
}

export interface SbxEnvSummary {
  validSyntax: boolean;
  schemaVersion?: string;
  name?: string;
  agent?: string;
  workspace?: string;
  workspaceClone: boolean;
  additionalWorkspaces: LiveWorkspaceSummary[];
  kits: string[];
  mcpServers: string[];
  envCount: number;
  argsCount: number;
  mountsCount: number;
  secretsCount: number;
  bindingsCount: number;
  registriesCount: number;
  ports: LivePortSummary[];
  lifecycleCount: number;
  cpus?: number;
  memory?: string;
  skills?: string;
  gpu: boolean;
  display: boolean;
}

export interface SbxEnvAnalysis {
  diagnostics: YamlDiagnostic[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
  declaredArgs: DeclaredArg[];
  sectionLines: Record<string, number>;
  summary: SbxEnvSummary;
}

const ARG_NAME_RE = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const MEMORY_RE = /^\d+(?:\.\d+)?(?:[kKmMgGtT]i?[bB]?|[bB])$/;
const DURATION_RE = /^(?:\d+(?:\.\d+)?(?:ns|us|µs|ms|s|m|h))+$/;

/**
 * Legitimate `sbxenv.yaml` documents nest only a handful of levels; the Rust
 * launcher rejects anything this deep. The analyzer walks the parsed tree
 * recursively during render, so an unbounded depth is a stack-overflow and
 * jank vector for a pasted draft.
 */
export const MAX_ANALYSIS_DEPTH = 64;

export const ANALYSIS_DEPTH_MESSAGE = `Document is nested more than ${MAX_ANALYSIS_DEPTH} levels deep here; Sandy does not analyze or launch environment files this deep.`;

interface ExtractedExpression {
  raw: string;
  expr: string;
  offsetInString: number;
}

/**
 * Find every unescaped `${{ ... }}` interpolation in a string, skipping
 * `$${{ ... }}` literal escapes.
 */
export function extractExpressions(text: string): ExtractedExpression[] {
  const results: ExtractedExpression[] = [];
  let idx = 0;
  while (idx < text.length) {
    const pos = text.indexOf("${{", idx);
    if (pos === -1) break;
    if (pos > 0 && text[pos - 1] === "$") {
      idx = pos + 3;
      continue;
    }
    const close = text.indexOf("}}", pos + 3);
    if (close === -1) break;
    results.push({
      raw: text.slice(pos, close + 2),
      expr: text.slice(pos + 3, close).trim(),
      offsetInString: pos,
    });
    idx = close + 2;
  }
  return results;
}

/** True when a scalar string contains an unescaped `${{ ... }}` expression. */
function isInterpolatedValue(value: unknown): boolean {
  return typeof value === "string" && extractExpressions(value).length > 0;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const temp = dp[j];
      dp[j] =
        a[i - 1] === b[j - 1]
          ? prev
          : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = temp;
    }
  }
  return dp[n];
}

function closestKey(unknown: string, candidates: readonly string[]): string | null {
  let best: string | null = null;
  let bestDist = Infinity;
  const lower = unknown.toLowerCase();
  for (const candidate of candidates) {
    const dist = levenshtein(lower, candidate.toLowerCase());
    if (dist < bestDist && dist <= Math.max(2, Math.floor(candidate.length / 3))) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

function nodeRange(node: Node | null | undefined): [number, number] {
  if (!node?.range) return [0, 0];
  return [node.range[0], node.range[1]];
}

function scalarText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function pairMap(map: YAMLMap): Map<string, Pair> {
  const out = new Map<string, Pair>();
  for (const item of map.items) {
    if (isPair(item) && isScalar(item.key)) {
      const key = scalarText(item.key.value);
      if (!out.has(key)) out.set(key, item);
    }
  }
  return out;
}

function replaceRange(source: string, from: number, to: number, replacement: string): string {
  return `${source.slice(0, from)}${replacement}${source.slice(to)}`;
}

/** Insert a new argument declaration into the document's `args:` block. */
function declareArgFix(argName: string): DiagnosticQuickFix {
  return {
    label: `Declare "${argName}" in args`,
    apply: (source: string) => {
      const lines = source.split("\n");
      const argsIdx = lines.findIndex((line) => /^args\s*:/.test(line));
      const entry = `  ${argName}:\n    required: true\n    description: ""`;
      if (argsIdx !== -1) {
        let insertAt = argsIdx + 1;
        while (insertAt < lines.length && (/^\s+/.test(lines[insertAt]) || lines[insertAt].trim() === "")) {
          insertAt += 1;
        }
        // Keep blank trailing lines after the new entry instead of before.
        while (insertAt > argsIdx + 1 && lines[insertAt - 1].trim() === "") {
          insertAt -= 1;
        }
        lines.splice(insertAt, 0, entry);
        return lines.join("\n");
      }
      const trimmedEnd = source.replace(/\s+$/, "");
      return `${trimmedEnd}\n\nargs:\n${entry}\n`;
    },
  };
}

function emptySummary(validSyntax: boolean): SbxEnvSummary {
  return {
    validSyntax,
    workspaceClone: false,
    additionalWorkspaces: [],
    kits: [],
    mcpServers: [],
    envCount: 0,
    argsCount: 0,
    mountsCount: 0,
    secretsCount: 0,
    bindingsCount: 0,
    registriesCount: 0,
    ports: [],
    lifecycleCount: 0,
    gpu: false,
    display: false,
  };
}

export function analyzeSbxEnvYaml(source: string): SbxEnvAnalysis {
  try {
    return analyzeDocument(source);
  } catch (error) {
    // Analysis runs synchronously during render and the unsaved draft lives in
    // that same subtree, so a walker bug must degrade to a diagnostic instead
    // of escaping to React. `warning` keeps Save available: a crash in Sandy
    // must not trap the user's draft.
    const detail = error instanceof Error ? error.message : String(error);
    return finalize(
      [
        {
          id: "d-analysis-fallback",
          severity: "warning",
          message: `Sandy could not finish analyzing this document (${detail}). The draft is unchanged; fix the YAML to resume validation.`,
          line: 1,
          col: 1,
          from: 0,
          to: 0,
        },
      ],
      [],
      {},
      emptySummary(false),
    );
  }
}

function analyzeDocument(source: string): SbxEnvAnalysis {
  const lineCounter = new LineCounter();
  const doc = parseDocument(source, {
    lineCounter,
    keepSourceTokens: true,
    prettyErrors: false,
    uniqueKeys: true,
  });

  const diagnostics: YamlDiagnostic[] = [];
  const declaredArgs: DeclaredArg[] = [];
  const referencedArgs = new Set<string>();
  const sectionLines: Record<string, number> = {};
  let diagSeq = 0;

  const pushDiag = (
    severity: DiagnosticSeverity,
    message: string,
    from: number,
    to: number,
    path?: string,
    fix?: DiagnosticQuickFix,
  ) => {
    const safeFrom = Math.max(0, Math.min(from, source.length));
    const pos = lineCounter.linePos(safeFrom);
    diagnostics.push({
      id: `d-${diagSeq++}`,
      severity,
      message,
      line: pos.line,
      col: pos.col,
      from: safeFrom,
      to: Math.max(safeFrom, Math.min(to, source.length)),
      path,
      fix,
    });
  };

  for (const err of doc.errors) {
    const [from, to] = err.pos ?? [0, 0];
    pushDiag("error", err.message.split("\n")[0] ?? "YAML syntax error", from, to);
  }
  for (const warn of doc.warnings) {
    const [from, to] = warn.pos ?? [0, 0];
    pushDiag("warning", warn.message.split("\n")[0] ?? "YAML warning", from, to);
  }

  const root = doc.contents;
  if (!source.trim()) {
    pushDiag("error", 'Environment file is empty. Required fields: "schemaVersion" and "agent".', 0, 0);
    return finalize(diagnostics, declaredArgs, sectionLines, emptySummary(false));
  }

  if (!root || !isMap(root)) {
    const [from, to] = nodeRange(root);
    pushDiag("error", "Top-level YAML value must be a mapping (key: value pairs).", from, to);
    return finalize(diagnostics, declaredArgs, sectionLines, emptySummary(false));
  }

  const rootPairs = pairMap(root);
  for (const [key, pair] of rootPairs) {
    const [from] = nodeRange(pair.key as Node);
    sectionLines[key] = lineCounter.linePos(from).line;
  }

  // First pass: collect declared `args` so expression validation knows every valid arg name.
  const argsPair = rootPairs.get("args");
  if (argsPair && isMap(argsPair.value)) {
    for (const item of argsPair.value.items) {
      if (!isPair(item) || !isScalar(item.key)) continue;
      const name = scalarText(item.key.value);
      const [keyFrom] = nodeRange(item.key);
      const line = lineCounter.linePos(keyFrom).line;
      let description: string | undefined;
      let defaultValue: string | undefined;
      let required = false;
      let enumValues: string[] | undefined;
      if (isMap(item.value)) {
        const argMap = pairMap(item.value);
        const descNode = argMap.get("description")?.value;
        if (isScalar(descNode) && typeof descNode.value === "string") description = descNode.value;
        const defNode = argMap.get("default")?.value;
        if (isScalar(defNode) && defNode.value !== null && defNode.value !== undefined) {
          defaultValue = scalarText(defNode.value);
        }
        const reqNode = argMap.get("required")?.value;
        if (isScalar(reqNode) && reqNode.value === true) required = true;
        const enumNode = argMap.get("enum")?.value;
        if (isSeq(enumNode)) {
          enumValues = enumNode.items
            .filter((entry): entry is Scalar => isScalar(entry) && typeof entry.value === "string")
            .map((entry) => String(entry.value));
        }
      }
      declaredArgs.push({ name, description, defaultValue, required, enumValues, line });
    }
  }
  const declaredArgNames = new Set(declaredArgs.map((arg) => arg.name));

  let depthExceeded = false;
  const reportDepthExceeded = (node: Node) => {
    const [from, to] = nodeRange(node);
    pushDiag("error", ANALYSIS_DEPTH_MESSAGE, from, to);
    depthExceeded = true;
  };

  // Validate expressions anywhere in keys or values. The depth budget bounds
  // both the recursion and the per-level path string.
  const checkExpressions = (
    node: Node | null | undefined,
    inArgs: boolean,
    path: string,
    depth: number,
  ) => {
    if (!node || depthExceeded) return;
    if (depth > MAX_ANALYSIS_DEPTH) {
      reportDepthExceeded(node);
      return;
    }
    if (isMap(node)) {
      for (const item of node.items) {
        if (!isPair(item)) continue;
        if (isScalar(item.key) && typeof item.key.value === "string") {
          const keyName = item.key.value;
          const exprs = extractExpressions(keyName);
          if (exprs.length > 0) {
            const [from, to] = nodeRange(item.key);
            pushDiag(
              "error",
              "Expressions `${{ ... }}` cannot be used in field names.",
              from,
              to,
              path ? `${path}.${keyName}` : keyName,
            );
          }
          const childPath = path ? `${path}.${keyName}` : keyName;
          checkExpressions(
            item.value as Node | null,
            inArgs || childPath === "args",
            childPath,
            depth + 1,
          );
        }
      }
    } else if (isSeq(node)) {
      node.items.forEach((entry, index) => {
        checkExpressions(entry as Node | null, inArgs, `${path}[${index}]`, depth + 1);
      });
    } else if (isScalar(node) && typeof node.value === "string") {
      const exprs = extractExpressions(node.value);
      const [from, to] = nodeRange(node);
      for (const item of exprs) {
        if (inArgs) {
          pushDiag(
            "error",
            `Expression \`${item.raw}\` cannot be used inside the \`args\` block.`,
            from,
            to,
            path,
          );
          continue;
        }
        if (item.expr === "env.projectDir" || item.expr === "env.fileDir") {
          continue;
        }
        if (item.expr.startsWith("env.args.")) {
          const argName = item.expr.slice("env.args.".length);
          if (!argName || !ARG_NAME_RE.test(argName)) {
            pushDiag("error", `Invalid argument reference \`${item.raw}\`.`, from, to, path);
          } else {
            referencedArgs.add(argName);
            if (!declaredArgNames.has(argName)) {
              pushDiag(
                "error",
                `Argument \`${argName}\` is referenced in \`${item.raw}\` but not declared in \`args\`.`,
                from,
                to,
                path,
                declareArgFix(argName),
              );
            }
          }
          continue;
        }
        pushDiag(
          "error",
          `Unknown expression \`${item.raw}\`. Supported expressions: \`env.projectDir\`, \`env.fileDir\`, or \`env.args.<NAME>\`.`,
          from,
          to,
          path,
        );
      }
    }
  };
  checkExpressions(root, false, "", 0);

  // Validate against JSON schema recursively.
  const validateNode = (
    node: Node | null | undefined,
    rawSchema: JsonSchemaNode,
    path: string,
    depth: number,
  ) => {
    if (!node || depthExceeded) return;
    if (depth > MAX_ANALYSIS_DEPTH) {
      reportDepthExceeded(node);
      return;
    }
    const schema = derefSchema(rawSchema);

    // Interpolated scalar expressions (`${{ env.args.cpus }}`) resolve at runtime
    // to any YAML type, so skip static type checks on interpolated scalars.
    if (isScalar(node) && isInterpolatedValue(node.value)) {
      return;
    }

    if (schema.oneOf && !schema.properties && !schema.type) {
      validateUnion(node, schema, path, depth);
      return;
    }

    const allowedTypes = schema.type
      ? Array.isArray(schema.type)
        ? schema.type
        : [schema.type]
      : undefined;

    if (allowedTypes) {
      const actual = yamlNodeType(node);
      const matchesType =
        allowedTypes.includes(actual) ||
        (actual === "integer" && allowedTypes.includes("number"));
      if (!matchesType) {
        const [from, to] = nodeRange(node);
        // Special helpful quick-fix when `schemaVersion: 1` is written as a number.
        if (path === "schemaVersion" && isScalar(node) && node.value === 1) {
          pushDiag(
            "warning",
            'schemaVersion should be quoted as string "1".',
            from,
            to,
            path,
            {
              label: 'Quote as "1"',
              apply: (src) => replaceRange(src, from, to, '"1"'),
            },
          );
          return;
        }
        pushDiag(
          "error",
          `Expected ${allowedTypes.join(" or ")} at \`${path || "root"}\`, got ${actual}.`,
          from,
          to,
          path,
        );
        return;
      }
    }

    if (schema.const !== undefined && isScalar(node)) {
      if (node.value !== schema.const) {
        const [from, to] = nodeRange(node);
        if (path === "schemaVersion" && node.value === 1) {
          pushDiag(
            "warning",
            'schemaVersion should be quoted as string "1".',
            from,
            to,
            path,
            {
              label: 'Quote as "1"',
              apply: (src) => replaceRange(src, from, to, '"1"'),
            },
          );
        } else {
          pushDiag(
            "error",
            `\`${path}\` must be ${JSON.stringify(schema.const)}.`,
            from,
            to,
            path,
            path === "schemaVersion"
              ? {
                  label: 'Set to "1"',
                  apply: (src) => replaceRange(src, from, to, '"1"'),
                }
              : undefined,
          );
        }
      }
      return;
    }

    if (schema.enum && isScalar(node)) {
      if (!schema.enum.includes(node.value as string | number | boolean)) {
        const [from, to] = nodeRange(node);
        const rawText = scalarText(node.value);
        const suggestion = closestKey(
          rawText,
          schema.enum.map((v) => String(v)),
        );
        pushDiag(
          "error",
          `Invalid value ${JSON.stringify(node.value)} for \`${path}\`. Expected one of: ${schema.enum.join(", ")}.`,
          from,
          to,
          path,
          suggestion
            ? {
                label: `Change to ${suggestion}`,
                apply: (src) => replaceRange(src, from, to, suggestion),
              }
            : undefined,
        );
      }
    }

    if (isScalar(node) && typeof node.value === "number") {
      const [from, to] = nodeRange(node);
      if (schema.minimum !== undefined && node.value < schema.minimum) {
        pushDiag("error", `\`${path}\` must be at least ${schema.minimum}.`, from, to, path);
      }
      if (schema.maximum !== undefined && node.value > schema.maximum) {
        pushDiag("error", `\`${path}\` must be at most ${schema.maximum}.`, from, to, path);
      }
    }

    if (isSeq(node) && schema.items) {
      node.items.forEach((item, index) => {
        validateNode(item as Node | null, schema.items!, `${path}[${index}]`, depth + 1);
      });
    }

    if (isMap(node)) {
      const map = pairMap(node);
      const knownProps = schema.properties ? Object.keys(schema.properties) : [];

      if (schema.required) {
        const [mapFrom, mapTo] = nodeRange(node);
        for (const req of schema.required) {
          if (!map.has(req)) {
            pushDiag(
              "error",
              `Missing required property \`${req}\`${path ? ` in \`${path}\`` : ""}.`,
              mapFrom,
              Math.min(mapTo, mapFrom + 20),
              path ? `${path}.${req}` : req,
            );
          }
        }
      }

      for (const [key, pair] of map) {
        const childPath = path ? `${path}.${key}` : key;
        const [keyFrom, keyTo] = nodeRange(pair.key as Node);

        if (schema.propertyNames?.pattern) {
          const re = new RegExp(schema.propertyNames.pattern);
          if (!re.test(key)) {
            pushDiag(
              "error",
              `Invalid property name \`${key}\` in \`${path}\`. Must start with a letter or underscore and contain only letters, numbers, underscores, or hyphens.`,
              keyFrom,
              keyTo,
              childPath,
            );
          }
        }

        if (schema.properties && key in schema.properties) {
          validateNode(pair.value as Node | null, schema.properties[key], childPath, depth + 1);
        } else if (schema.additionalProperties === false) {
          const suggestion = closestKey(key, knownProps);
          const hint = suggestion ? ` Did you mean \`${suggestion}\`?` : "";
          pushDiag(
            "error",
            `Unknown property \`${key}\`${path ? ` in \`${path}\`` : ""}.${hint}`,
            keyFrom,
            keyTo,
            childPath,
            suggestion
              ? {
                  label: `Rename to "${suggestion}"`,
                  apply: (src) => replaceRange(src, keyFrom, keyTo, suggestion),
                }
              : undefined,
          );
        } else if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
          validateNode(pair.value as Node | null, schema.additionalProperties, childPath, depth + 1);
        }
      }
    }
  };

  const validateUnion = (node: Node, schema: JsonSchemaNode, path: string, depth: number) => {
    const branches = (schema.oneOf ?? []).map(derefSchema);
    if (isScalar(node)) {
      const scalarBranch = branches.find(
        (branch) => branch.type === "string" || branch.type === "number" || branch.type === "boolean",
      );
      if (scalarBranch) {
        validateNode(node, scalarBranch, path, depth);
        return;
      }
    }
    if (isMap(node)) {
      const objectBranch = branches.find((branch) => branch.type === "object" || branch.properties);
      if (objectBranch) {
        validateNode(node, objectBranch, path, depth);
        return;
      }
    }
    const [from, to] = nodeRange(node);
    const expected = branches.map((b) => b.type ?? "object").join(" or ");
    pushDiag("error", `Expected ${expected} at \`${path}\`, got ${yamlNodeType(node)}.`, from, to, path);
  };

  validateNode(root, SBXENV_JSON_SCHEMA, "", 0);

  // Domain-specific semantic & security rules from the official Docker docs.
  runDomainChecks(rootPairs, referencedArgs, pushDiag);

  const summary = extractSummary(rootPairs, doc.errors.length === 0 && !depthExceeded);
  return finalize(diagnostics, declaredArgs, sectionLines, summary);
}

function yamlNodeType(node: Node): string {
  if (isMap(node)) return "object";
  if (isSeq(node)) return "array";
  if (isScalar(node)) {
    const v = node.value;
    if (v === null || v === undefined) return "null";
    if (typeof v === "boolean") return "boolean";
    if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
    return "string";
  }
  return "unknown";
}

function runDomainChecks(
  rootPairs: Map<string, Pair>,
  referencedArgs: Set<string>,
  pushDiag: (
    severity: DiagnosticSeverity,
    message: string,
    from: number,
    to: number,
    path?: string,
    fix?: DiagnosticQuickFix,
  ) => void,
) {
  // 1. `name` length check (Launch sanitizes spaces for sandbox names automatically)
  const nameVal = rootPairs.get("name")?.value as Node | null;
  if (isScalar(nameVal) && typeof nameVal.value === "string" && !isInterpolatedValue(nameVal.value)) {
    const trimmed = nameVal.value.trim();
    if (trimmed.length > 128) {
      const [from, to] = nodeRange(nameVal);
      pushDiag(
        "error",
        "Environment `name` must be at most 128 characters.",
        from,
        to,
        "name",
      );
    }
  }

  // 2. `agent` non-empty check
  const agentVal = rootPairs.get("agent")?.value as Node | null;
  if (isScalar(agentVal) && typeof agentVal.value === "string" && !agentVal.value.trim()) {
    const [from, to] = nodeRange(agentVal);
    pushDiag("error", "`agent` cannot be empty.", from, to, "agent");
  }

  // 3. `args` oneOf (`default` vs `required: true`), `enum` vs `pattern`, default in enum, unused args
  const argsNode = rootPairs.get("args")?.value as Node | null;
  if (isMap(argsNode)) {
    for (const item of argsNode.items) {
      if (!isPair(item) || !isScalar(item.key) || !isMap(item.value)) continue;
      const argName = scalarText(item.key.value);
      const argPath = `args.${argName}`;
      const props = pairMap(item.value);
      const [keyFrom, keyTo] = nodeRange(item.key);
      const hasDefault = props.has("default");
      const reqNode = props.get("required")?.value as Node | null;
      const isReqTrue = isScalar(reqNode) && reqNode.value === true;
      const hasReq = props.has("required");

      if (hasDefault && hasReq) {
        pushDiag(
          "error",
          `Argument \`${argName}\` cannot set both \`default\` and \`required\`. Set either \`default\` or \`required: true\`.`,
          keyFrom,
          keyTo,
          argPath,
        );
      } else if (!hasDefault && !isReqTrue) {
        pushDiag(
          "error",
          `Argument \`${argName}\` must set either \`default\` or \`required: true\`.`,
          keyFrom,
          keyTo,
          argPath,
        );
      }

      if (props.has("enum") && props.has("pattern")) {
        pushDiag(
          "error",
          `Argument \`${argName}\` cannot use \`enum\` and \`pattern\` together.`,
          keyFrom,
          keyTo,
          argPath,
        );
      }

      const defVal = props.get("default")?.value as Node | null;
      const enumVal = props.get("enum")?.value as Node | null;
      if (isScalar(defVal) && typeof defVal.value === "string" && isSeq(enumVal)) {
        const choices = enumVal.items
          .filter((e): e is Scalar => isScalar(e) && typeof e.value === "string")
          .map((e) => String(e.value));
        if (choices.length > 0 && !choices.includes(defVal.value)) {
          const [from, to] = nodeRange(defVal);
          pushDiag(
            "error",
            `Default value ${JSON.stringify(defVal.value)} for \`${argName}\` is not in its \`enum\` list.`,
            from,
            to,
            `${argPath}.default`,
          );
        }
      }

      if (!referencedArgs.has(argName)) {
        pushDiag(
          "info",
          `Argument \`${argName}\` is declared but never referenced via \`\${{ env.args.${argName} }}\`.`,
          keyFrom,
          keyTo,
          argPath,
        );
      }
    }
  }

  // 4. `additionalWorkspaces` target validation & duplicate targets
  const extraNode = rootPairs.get("additionalWorkspaces")?.value as Node | null;
  if (isSeq(extraNode)) {
    const seenTargets = new Set<string>();
    extraNode.items.forEach((item, index) => {
      if (!isMap(item)) return;
      const props = pairMap(item);
      const pathVal = props.get("path")?.value as Node | null;
      const targetVal = props.get("target")?.value as Node | null;
      if (isScalar(targetVal) && typeof targetVal.value === "string" && !isInterpolatedValue(targetVal.value)) {
        const t = targetVal.value.trim();
        if (t && (!t.startsWith("/") || t.includes(":"))) {
          const [from, to] = nodeRange(targetVal);
          pushDiag(
            "error",
            "Additional workspace `target` must be an absolute POSIX path starting with `/` and without `:`.",
            from,
            to,
            `additionalWorkspaces[${index}].target`,
          );
        }
      }
      const effectiveTarget =
        isScalar(targetVal) && typeof targetVal.value === "string" && targetVal.value.trim()
          ? targetVal.value.trim()
          : isScalar(pathVal) && typeof pathVal.value === "string"
            ? pathVal.value.trim()
            : "";
      if (effectiveTarget) {
        if (seenTargets.has(effectiveTarget)) {
          const [from, to] = nodeRange(item);
          pushDiag(
            "warning",
            `Duplicate additional workspace target \`${effectiveTarget}\`: later entry replaces the earlier one.`,
            from,
            to,
            `additionalWorkspaces[${index}]`,
          );
        }
        seenTargets.add(effectiveTarget);
      }
    });
  }

  // 5. `env` shell-style `${VAR}` warning
  const envNode = rootPairs.get("env")?.value as Node | null;
  if (isMap(envNode)) {
    for (const item of envNode.items) {
      if (!isPair(item) || !isScalar(item.key) || !isScalar(item.value)) continue;
      if (typeof item.value.value !== "string") continue;
      const key = scalarText(item.key.value);
      if (/\$\{(?!\{)[A-Za-z_][A-Za-z0-9_]*\}/.test(item.value.value)) {
        const [from, to] = nodeRange(item.value);
        pushDiag(
          "info",
          `\`${key}\` uses shell-style \`\${VAR}\`, which is not expanded from the host environment. Use \`\${{ env.args.NAME }}\` for parameterized values.`,
          from,
          to,
          `env.${key}`,
        );
      }
    }
  }

  // 6. `sandboxOptions`: memory format hint & writableEnvFiles security warning
  const optsNode = rootPairs.get("sandboxOptions")?.value as Node | null;
  if (isMap(optsNode)) {
    const props = pairMap(optsNode);
    const memNode = props.get("memory")?.value as Node | null;
    if (isScalar(memNode) && typeof memNode.value === "string" && !isInterpolatedValue(memNode.value)) {
      if (memNode.value.trim() && !MEMORY_RE.test(memNode.value.trim())) {
        const [from, to] = nodeRange(memNode);
        pushDiag(
          "warning",
          `Memory limit ${JSON.stringify(memNode.value)} looks unusual. Expected a size such as \`8g\` or \`512m\`.`,
          from,
          to,
          "sandboxOptions.memory",
        );
      }
    }
    const writableNode = props.get("writableEnvFiles")?.value as Node | null;
    if (isScalar(writableNode) && writableNode.value === true) {
      const [from, to] = nodeRange(writableNode);
      pushDiag(
        "warning",
        "`writableEnvFiles: true` lets the sandbox agent modify environment files that can declare host commands.",
        from,
        to,
        "sandboxOptions.writableEnvFiles",
      );
    }
  }

  // 7. `secrets`: exactly one of value/ref/command, snapshot rules, literal warning, backend only with ref
  const secretsNode = rootPairs.get("secrets")?.value as Node | null;
  if (isMap(secretsNode)) {
    for (const item of secretsNode.items) {
      if (!isPair(item) || !isScalar(item.key) || !isMap(item.value)) continue;
      const svc = scalarText(item.key.value);
      const props = pairMap(item.value);
      const [keyFrom, keyTo] = nodeRange(item.key);
      const sources = ["value", "ref", "command"].filter((k) => props.has(k));
      if (sources.length !== 1) {
        pushDiag(
          "error",
          `Secret \`${svc}\` must specify exactly one of \`value\`, \`ref\`, or \`command\`.`,
          keyFrom,
          keyTo,
          `secrets.${svc}`,
        );
      }
      if (props.has("value")) {
        const [from, to] = nodeRange(props.get("value")!.key as Node);
        pushDiag(
          "warning",
          `Secret \`${svc}\` uses a literal \`value\`, visible to anyone who reads this file. Prefer \`ref\` or \`command\`.`,
          from,
          to,
          `secrets.${svc}.value`,
        );
      }
      const snapshotVal = props.get("snapshot")?.value as Node | null;
      const isSnapshot = isScalar(snapshotVal) && snapshotVal.value === true;
      if (isSnapshot) {
        if (props.has("refresh")) {
          const [from, to] = nodeRange(props.get("refresh")!.key as Node);
          pushDiag(
            "error",
            `Secret \`${svc}\` cannot combine \`snapshot: true\` with \`refresh\`.`,
            from,
            to,
            `secrets.${svc}.refresh`,
          );
        }
        const noVerifyVal = props.get("noVerify")?.value as Node | null;
        if (isScalar(noVerifyVal) && noVerifyVal.value === true) {
          const [from, to] = nodeRange(props.get("noVerify")!.key as Node);
          pushDiag(
            "error",
            `Secret \`${svc}\` cannot combine \`snapshot: true\` with \`noVerify: true\`.`,
            from,
            to,
            `secrets.${svc}.noVerify`,
          );
        }
      }
      if (props.has("backend") && !props.has("ref")) {
        const [from, to] = nodeRange(props.get("backend")!.key as Node);
        pushDiag(
          "warning",
          `\`backend\` on secret \`${svc}\` only applies to vault \`ref\` sources.`,
          from,
          to,
          `secrets.${svc}.backend`,
        );
      }
      const refreshVal = props.get("refresh")?.value as Node | null;
      if (isScalar(refreshVal) && typeof refreshVal.value === "string" && !isInterpolatedValue(refreshVal.value)) {
        const r = refreshVal.value.trim();
        if (r && r !== "on-demand" && !DURATION_RE.test(r)) {
          const [from, to] = nodeRange(refreshVal);
          pushDiag(
            "warning",
            `\`refresh\` value ${JSON.stringify(r)} should be \`on-demand\` or a duration such as \`55m\`.`,
            from,
            to,
            `secrets.${svc}.refresh`,
          );
        }
      }
    }
  }

  // 8. `registries`: secret/username oneOf + literal value warning
  const registriesNode = rootPairs.get("registries")?.value as Node | null;
  if (isMap(registriesNode)) {
    for (const item of registriesNode.items) {
      if (!isPair(item) || !isScalar(item.key) || !isMap(item.value)) continue;
      const host = scalarText(item.key.value);
      const props = pairMap(item.value);
      for (const field of ["secret", "username"] as const) {
        const sub = props.get(field)?.value as Node | null;
        if (!isMap(sub)) continue;
        const subProps = pairMap(sub);
        const sources = ["value", "ref", "command"].filter((k) => subProps.has(k));
        if (sources.length !== 1) {
          const [from, to] = nodeRange(props.get(field)!.key as Node);
          pushDiag(
            "error",
            `\`registries.${host}.${field}\` must specify exactly one of \`value\`, \`ref\`, or \`command\`.`,
            from,
            to,
            `registries.${host}.${field}`,
          );
        }
        if (field === "secret" && subProps.has("value")) {
          const [from, to] = nodeRange(subProps.get("value")!.key as Node);
          pushDiag(
            "warning",
            `Registry \`${host}\` uses a literal \`value\`. Prefer \`ref\` or \`command\`.`,
            from,
            to,
            `registries.${host}.secret.value`,
          );
        }
      }
    }
  }

  // 9. `mcp.servers`: oneOf url/command, args only with command, duplicate server names
  const mcpNode = rootPairs.get("mcp")?.value as Node | null;
  if (isMap(mcpNode)) {
    const servers = pairMap(mcpNode).get("servers")?.value as Node | null;
    if (isSeq(servers)) {
      const seenNames = new Set<string>();
      servers.items.forEach((entry, index) => {
        if (!isMap(entry)) return;
        const props = pairMap(entry);
        const [from, to] = nodeRange(entry);
        const hasUrl = props.has("url");
        const hasCommand = props.has("command");
        if (hasUrl === hasCommand) {
          pushDiag(
            "error",
            `MCP server entry #${index + 1} must set exactly one of \`url\` or \`command\`.`,
            from,
            to,
            `mcp.servers[${index}]`,
          );
        }
        if (props.has("args") && hasUrl && !hasCommand) {
          const [aFrom, aTo] = nodeRange(props.get("args")!.key as Node);
          pushDiag(
            "warning",
            "`args` only applies to local `command` MCP servers, not remote `url` servers.",
            aFrom,
            aTo,
            `mcp.servers[${index}].args`,
          );
        }
        const nameNode = props.get("name")?.value as Node | null;
        if (isScalar(nameNode) && typeof nameNode.value === "string" && nameNode.value.trim()) {
          const serverName = nameNode.value.trim();
          if (seenNames.has(serverName)) {
            const [nFrom, nTo] = nodeRange(nameNode);
            pushDiag(
              "warning",
              `Duplicate MCP server \`${serverName}\`: later entry replaces the earlier one.`,
              nFrom,
              nTo,
              `mcp.servers[${index}].name`,
            );
          }
          seenNames.add(serverName);
        }
      });
    }
  }

  // 10. `ports`: duplicate (sandbox, effectiveProtocol) check
  const portsNode = rootPairs.get("ports")?.value as Node | null;
  if (isSeq(portsNode)) {
    const seen = new Set<string>();
    portsNode.items.forEach((entry, index) => {
      if (!isMap(entry)) return;
      const props = pairMap(entry);
      const sandboxVal = props.get("sandbox")?.value as Node | null;
      if (!isScalar(sandboxVal) || typeof sandboxVal.value !== "number") return;
      const protoVal = props.get("protocol")?.value as Node | null;
      const hostIpVal = props.get("hostIP")?.value as Node | null;
      const isIpv6 =
        isScalar(hostIpVal) && typeof hostIpVal.value === "string" && hostIpVal.value.includes(":");
      const proto =
        isScalar(protoVal) && typeof protoVal.value === "string"
          ? protoVal.value.toLowerCase()
          : isIpv6
            ? "tcp6"
            : "tcp4";
      const key = `${sandboxVal.value}/${proto}`;
      if (seen.has(key)) {
        const [from, to] = nodeRange(entry);
        pushDiag(
          "warning",
          `Duplicate port mapping \`${key}\`: later entry replaces the earlier one.`,
          from,
          to,
          `ports[${index}]`,
        );
      }
      seen.add(key);
    });
  }

  // 11. `lifecycle`: timeout Go duration format check
  const lifecycleNode = rootPairs.get("lifecycle")?.value as Node | null;
  if (isMap(lifecycleNode)) {
    for (const phase of ["initialize", "postCreate", "preRemove"] as const) {
      const seq = pairMap(lifecycleNode).get(phase)?.value as Node | null;
      if (!isSeq(seq)) continue;
      seq.items.forEach((entry, index) => {
        if (!isMap(entry)) return;
        const timeoutNode = pairMap(entry).get("timeout")?.value as Node | null;
        if (isScalar(timeoutNode) && typeof timeoutNode.value === "string" && !isInterpolatedValue(timeoutNode.value)) {
          const value = timeoutNode.value.trim();
          if (value && !DURATION_RE.test(value)) {
            const [from, to] = nodeRange(timeoutNode);
            pushDiag(
              "warning",
              `Timeout ${JSON.stringify(value)} should be a duration such as \`90s\` or \`5m\`.`,
              from,
              to,
              `lifecycle.${phase}[${index}].timeout`,
            );
          }
        }
      });
    }
  }
}

function extractSummary(rootPairs: Map<string, Pair>, validSyntax: boolean): SbxEnvSummary {
  const summary = emptySummary(validSyntax);

  const schemaVal = rootPairs.get("schemaVersion")?.value;
  if (isScalar(schemaVal) && schemaVal.value !== null && schemaVal.value !== undefined) {
    summary.schemaVersion = scalarText(schemaVal.value);
  }
  const nameVal = rootPairs.get("name")?.value;
  if (isScalar(nameVal) && typeof nameVal.value === "string" && nameVal.value.trim()) {
    summary.name = nameVal.value.trim();
  }
  const agentVal = rootPairs.get("agent")?.value;
  if (isScalar(agentVal) && typeof agentVal.value === "string" && agentVal.value.trim()) {
    summary.agent = agentVal.value.trim();
  }

  const wsVal = rootPairs.get("workspace")?.value;
  if (isScalar(wsVal) && typeof wsVal.value === "string") {
    summary.workspace = wsVal.value;
  } else if (isMap(wsVal)) {
    const wsProps = pairMap(wsVal);
    const p = wsProps.get("path")?.value;
    if (isScalar(p) && typeof p.value === "string") summary.workspace = p.value;
    const clone = wsProps.get("clone")?.value;
    if (isScalar(clone) && clone.value === true) summary.workspaceClone = true;
  }

  const extraVal = rootPairs.get("additionalWorkspaces")?.value;
  if (isSeq(extraVal)) {
    for (const item of extraVal.items) {
      if (!isMap(item)) continue;
      const props = pairMap(item);
      const p = props.get("path")?.value;
      if (!isScalar(p) || typeof p.value !== "string" || !p.value.trim()) continue;
      const t = props.get("target")?.value;
      const ro = props.get("readOnly")?.value;
      summary.additionalWorkspaces.push({
        path: p.value,
        target: isScalar(t) && typeof t.value === "string" ? t.value : "",
        readOnly: isScalar(ro) && ro.value === true,
      });
    }
  }

  const kitsVal = rootPairs.get("kits")?.value;
  if (isSeq(kitsVal)) {
    for (const item of kitsVal.items) {
      if (isScalar(item) && typeof item.value === "string" && item.value.trim()) {
        summary.kits.push(item.value.trim());
      } else if (isMap(item)) {
        const src = pairMap(item).get("source")?.value;
        if (isScalar(src) && typeof src.value === "string" && src.value.trim()) {
          summary.kits.push(src.value.trim());
        }
      }
    }
  }

  const mcpSet = new Set<string>();
  const mcpVal = rootPairs.get("mcp")?.value;
  if (isMap(mcpVal)) {
    const servers = pairMap(mcpVal).get("servers")?.value;
    if (isSeq(servers)) {
      for (const item of servers.items) {
        if (!isMap(item)) continue;
        const n = pairMap(item).get("name")?.value;
        if (isScalar(n) && typeof n.value === "string" && n.value.trim()) {
          mcpSet.add(n.value.trim());
        }
      }
    }
  }

  const lifecycleVal = rootPairs.get("lifecycle")?.value;
  if (isMap(lifecycleVal)) {
    const lcProps = pairMap(lifecycleVal);
    for (const phase of ["initialize", "postCreate", "preRemove"] as const) {
      const seq = lcProps.get(phase)?.value;
      if (!isSeq(seq)) continue;
      summary.lifecycleCount += seq.items.length;
      if (phase === "postCreate") {
        for (const item of seq.items) {
          if (!isMap(item)) continue;
          const props = pairMap(item);
          const n = props.get("name")?.value;
          const cmd = props.get("command")?.value;
          if (
            isScalar(n) &&
            n.value === "Load MCP server tools" &&
            isScalar(cmd) &&
            typeof cmd.value === "string"
          ) {
            const match = /^sbx mcp load "([^"]+)" --sandbox "/.exec(cmd.value);
            if (match) mcpSet.add(match[1]);
          }
        }
      }
    }
  }
  summary.mcpServers = [...mcpSet];

  const envVal = rootPairs.get("env")?.value;
  if (isMap(envVal)) summary.envCount = envVal.items.length;
  const argsVal = rootPairs.get("args")?.value;
  if (isMap(argsVal)) summary.argsCount = argsVal.items.length;
  const mountsVal = rootPairs.get("mounts")?.value;
  if (isMap(mountsVal)) summary.mountsCount = mountsVal.items.length;
  const secretsVal = rootPairs.get("secrets")?.value;
  if (isMap(secretsVal)) summary.secretsCount = secretsVal.items.length;
  const bindingsVal = rootPairs.get("bindings")?.value;
  if (isMap(bindingsVal)) summary.bindingsCount = bindingsVal.items.length;
  const registriesVal = rootPairs.get("registries")?.value;
  if (isMap(registriesVal)) summary.registriesCount = registriesVal.items.length;

  const portsVal = rootPairs.get("ports")?.value;
  if (isSeq(portsVal)) {
    for (const item of portsVal.items) {
      if (!isMap(item)) continue;
      const props = pairMap(item);
      const sb = props.get("sandbox")?.value;
      if (!isScalar(sb) || typeof sb.value !== "number") continue;
      const h = props.get("host")?.value;
      const proto = props.get("protocol")?.value;
      summary.ports.push({
        sandbox: sb.value,
        host: isScalar(h) && typeof h.value === "number" ? h.value : undefined,
        protocol: isScalar(proto) && typeof proto.value === "string" ? proto.value : undefined,
      });
    }
  }

  const optsVal = rootPairs.get("sandboxOptions")?.value;
  if (isMap(optsVal)) {
    const props = pairMap(optsVal);
    const cpus = props.get("cpus")?.value;
    if (isScalar(cpus) && typeof cpus.value === "number" && cpus.value > 0) summary.cpus = cpus.value;
    const mem = props.get("memory")?.value;
    if (isScalar(mem) && typeof mem.value === "string" && mem.value.trim()) summary.memory = mem.value.trim();
    const skills = props.get("skills")?.value;
    if (isScalar(skills) && typeof skills.value === "string" && skills.value.trim()) {
      summary.skills = skills.value.trim();
    }
    const gpu = props.get("gpu")?.value;
    if (isScalar(gpu) && gpu.value === true) summary.gpu = true;
    const display = props.get("display")?.value;
    if (isScalar(display) && display.value === true) summary.display = true;
  }

  return summary;
}

function finalize(
  diagnostics: YamlDiagnostic[],
  declaredArgs: DeclaredArg[],
  sectionLines: Record<string, number>,
  summary: SbxEnvSummary,
): SbxEnvAnalysis {
  let errorCount = 0;
  let warningCount = 0;
  let infoCount = 0;
  for (const diag of diagnostics) {
    if (diag.severity === "error") errorCount += 1;
    else if (diag.severity === "warning") warningCount += 1;
    else infoCount += 1;
  }
  return { diagnostics, errorCount, warningCount, infoCount, declaredArgs, sectionLines, summary };
}
