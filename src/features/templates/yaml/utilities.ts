/**
 * Specialized editing utilities for `sbxenv.yaml`:
 * - Smart section & item inserters that merge into existing blocks
 * - One-click workspace string <-> clone-mode object toggle
 * - Comment-preserving canonical YAML formatter
 * - Smart YAML Enter auto-indent, Tab/Shift+Tab indent, and line commenting
 */

import { isMap, isPair, isScalar, parseDocument } from "yaml";
import { TOP_LEVEL_ORDER } from "./schema";

export interface EditTransformResult {
  content: string;
  selectionStart: number;
  selectionEnd: number;
}

/**
 * The `<textarea>` API exposes and indexes an LF-only string: it rewrites both
 * CRLF and lone CR. Every offset helper here works on `\n`, so callers must
 * normalize before mixing DOM offsets with content.
 */
export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

/**
 * The line ending a file already uses, so a save can write the same style back
 * instead of silently reformatting a linked Windows file. Mixed content unifies
 * on CRLF because a single CRLF is enough evidence of a Windows file.
 */
export function detectLineEnding(text: string): "\r\n" | "\n" {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

export function applyLineEnding(text: string, eol: "\r\n" | "\n"): string {
  const normalized = normalizeLineEndings(text);
  return eol === "\n" ? normalized : normalized.replace(/\n/g, "\r\n");
}

export interface SnippetDefinition {
  id: string;
  group: "Workspace & Mounts" | "Kits & Runtime" | "Parameters" | "Credentials & Security" | "MCP & Lifecycle";
  label: string;
  detail: string;
  /** Top-level section key this snippet belongs to. */
  section: string;
  /** Complete top-level YAML block when the section does not yet exist. */
  fullBlock: string;
  /** Indented child item appended when the section already exists (null = jump to existing section). */
  appendItem: string | null;
  /** Substring inside the inserted text to select so the user can type immediately. */
  selectToken?: string;
}

export const SBXENV_SNIPPETS: readonly SnippetDefinition[] = [
  {
    id: "workspace-clone",
    group: "Workspace & Mounts",
    label: "Workspace (clone mode)",
    detail: "Private copy of a workspace directory",
    section: "workspace",
    fullBlock: "workspace:\n  path: ./app\n  clone: true",
    appendItem: null,
    selectToken: "./app",
  },
  {
    id: "additional-workspace",
    group: "Workspace & Mounts",
    label: "Additional workspace",
    detail: "Extra host directory mount (optional readOnly)",
    section: "additionalWorkspaces",
    fullBlock: "additionalWorkspaces:\n  - path: ../shared\n    target: /workspace/shared\n    readOnly: true",
    appendItem: "  - path: ../shared\n    target: /workspace/shared\n    readOnly: true",
    selectToken: "../shared",
  },
  {
    id: "mount",
    group: "Workspace & Mounts",
    label: "Kit host mount",
    detail: "Bind a host directory to a kit-declared mount path",
    section: "mounts",
    fullBlock: "mounts:\n  /home/agent/cache: ./cache",
    appendItem: "  /home/agent/cache: ./cache",
    selectToken: "./cache",
  },
  {
    id: "kit-oci",
    group: "Kits & Runtime",
    label: "Kit (OCI / Git / local)",
    detail: "Add a kit or mixin reference",
    section: "kits",
    fullBlock: "kits:\n  - docker.io/sbx/playwright:1.61.1",
    appendItem: "  - docker.io/sbx/playwright:1.61.1",
    selectToken: "docker.io/sbx/playwright:1.61.1",
  },
  {
    id: "kit-with-args",
    group: "Kits & Runtime",
    label: "Kit with arguments",
    detail: "Kit entry passing custom arg values",
    section: "kits",
    fullBlock: "kits:\n  - source: ./kits/tool\n    args:\n      version: latest",
    appendItem: "  - source: ./kits/tool\n    args:\n      version: latest",
    selectToken: "./kits/tool",
  },
  {
    id: "env-var",
    group: "Kits & Runtime",
    label: "Environment variable",
    detail: "Inject a key-value pair into the sandbox",
    section: "env",
    fullBlock: "env:\n  NODE_ENV: development",
    appendItem: "  NODE_ENV: development",
    selectToken: "NODE_ENV",
  },
  {
    id: "sandbox-options",
    group: "Kits & Runtime",
    label: "Sandbox options",
    detail: "CPUs, memory, pullPolicy, and skills access",
    section: "sandboxOptions",
    fullBlock: "sandboxOptions:\n  cpus: 4\n  memory: 8g\n  pullPolicy: always\n  skills: readonly",
    appendItem: null,
    selectToken: "4",
  },
  {
    id: "port",
    group: "Kits & Runtime",
    label: "Published port",
    detail: "Forward a sandbox port to the host",
    section: "ports",
    fullBlock: "ports:\n  - sandbox: 3000\n    host: 3000\n    protocol: tcp4",
    appendItem: "  - sandbox: 3000\n    host: 3000\n    protocol: tcp4",
    selectToken: "3000",
  },
  {
    id: "entrypoint-cmd",
    group: "Kits & Runtime",
    label: "Launch entrypoint & cmd",
    detail: "Override what `sbx env run` executes",
    section: "entrypoint",
    fullBlock: 'entrypoint: ["/bin/sh", "-c"]\ncmd: ["echo hello"]',
    appendItem: null,
    selectToken: "echo hello",
  },
  {
    id: "arg-default",
    group: "Parameters",
    label: "Parameter with default",
    detail: "Reusable `${{ env.args.NAME }}` input with fallback",
    section: "args",
    fullBlock: 'args:\n  channel:\n    default: stable\n    description: "Release channel"\n    enum:\n      - stable\n      - beta',
    appendItem: '  channel:\n    default: stable\n    description: "Release channel"',
    selectToken: "channel",
  },
  {
    id: "arg-required",
    group: "Parameters",
    label: "Required parameter",
    detail: "Caller must pass `--env-arg NAME=VALUE`",
    section: "args",
    fullBlock: 'args:\n  endpoint:\n    required: true\n    description: "API endpoint URL"',
    appendItem: '  endpoint:\n    required: true\n    description: "API endpoint URL"',
    selectToken: "endpoint",
  },
  {
    id: "secret-ref",
    group: "Credentials & Security",
    label: "Secret (vault ref)",
    detail: "Resolve a secret from a vault URI (e.g. 1Password)",
    section: "secrets",
    fullBlock: "secrets:\n  anthropic:\n    ref: op://Private/Anthropic/api-key\n    refresh: 55m",
    appendItem: "  anthropic:\n    ref: op://Private/Anthropic/api-key\n    refresh: 55m",
    selectToken: "op://Private/Anthropic/api-key",
  },
  {
    id: "secret-command",
    group: "Credentials & Security",
    label: "Secret (host command)",
    detail: "Obtain a token dynamically from a host CLI command",
    section: "secrets",
    fullBlock: "secrets:\n  github:\n    command: gh auth token",
    appendItem: "  github:\n    command: gh auth token",
    selectToken: "gh auth token",
  },
  {
    id: "binding",
    group: "Credentials & Security",
    label: "Credential binding",
    detail: "Approve domains for service credential injection",
    section: "bindings",
    fullBlock: "bindings:\n  github:\n    apiKey:\n      domains:\n        - api.github.com",
    appendItem: "  github:\n    apiKey:\n      domains:\n        - api.github.com",
    selectToken: "api.github.com",
  },
  {
    id: "registry",
    group: "Credentials & Security",
    label: "Registry credentials",
    detail: "OCI registry pull token (e.g. ghcr.io)",
    section: "registries",
    fullBlock: "registries:\n  ghcr.io:\n    secret:\n      command: gh auth token",
    appendItem: "  ghcr.io:\n    secret:\n      command: gh auth token",
    selectToken: "ghcr.io",
  },
  {
    id: "mcp-remote",
    group: "MCP & Lifecycle",
    label: "MCP server (remote URL)",
    detail: "Register a hosted remote MCP server",
    section: "mcp",
    fullBlock: "mcp:\n  servers:\n    - name: docs\n      url: https://mcp.example.com/mcp",
    appendItem: null,
    selectToken: "https://mcp.example.com/mcp",
  },
  {
    id: "mcp-local",
    group: "MCP & Lifecycle",
    label: "MCP server (local command)",
    detail: "Register a sandbox-scoped local stdio MCP server",
    section: "mcp",
    fullBlock: 'mcp:\n  servers:\n    - name: local-tools\n      command: npx\n      args: ["-y", "@modelcontextprotocol/server-filesystem", "."]',
    appendItem: null,
    selectToken: "local-tools",
  },
  {
    id: "lifecycle-postcreate",
    group: "MCP & Lifecycle",
    label: "Lifecycle hook (postCreate)",
    detail: "Run a host command after sandbox creation",
    section: "lifecycle",
    fullBlock: 'lifecycle:\n  postCreate:\n    - name: Seed fixtures\n      command: ./scripts/seed.sh\n      timeout: 3m',
    appendItem: null,
    selectToken: "./scripts/seed.sh",
  },
];

export const SNIPPET_GROUPS = [
  "Workspace & Mounts",
  "Kits & Runtime",
  "Parameters",
  "Credentials & Security",
  "MCP & Lifecycle",
] as const;

function findTopLevelSectionRange(lines: readonly string[], section: string): { start: number; end: number } | null {
  const startRe = new RegExp(`^${section}\\s*:`);
  const start = lines.findIndex((line) => startRe.test(line));
  if (start === -1) return null;
  let end = start + 1;
  while (end < lines.length) {
    const line = lines[end];
    if (line.trim() !== "" && !/^\s/.test(line) && !line.trimStart().startsWith("#")) {
      break;
    }
    end += 1;
  }
  while (end > start + 1 && lines[end - 1].trim() === "") {
    end -= 1;
  }
  return { start, end };
}

function selectInsertedToken(content: string, insertedAt: number, insertedText: string, token?: string): EditTransformResult {
  if (token) {
    const rel = insertedText.indexOf(token);
    if (rel !== -1) {
      return {
        content,
        selectionStart: insertedAt + rel,
        selectionEnd: insertedAt + rel + token.length,
      };
    }
  }
  const end = insertedAt + insertedText.length;
  return { content, selectionStart: end, selectionEnd: end };
}

/**
 * Insert a schema snippet cleanly into the document. If the target section
 * already exists and supports appending items, merges the new item into that
 * section; otherwise appends a new top-level block (or focuses the existing one).
 */
export function insertSbxSnippet(source: string, snippetId: string): EditTransformResult | null {
  const snippet = SBXENV_SNIPPETS.find((item) => item.id === snippetId);
  if (!snippet) return null;

  const lines = source.split("\n");
  const existing = findTopLevelSectionRange(lines, snippet.section);

  // Special merge for `mcp.servers` when `mcp:` already exists
  if (existing && snippet.section === "mcp") {
    const itemBlock =
      snippet.id === "mcp-remote"
        ? "    - name: docs\n      url: https://mcp.example.com/mcp"
        : '    - name: local-tools\n      command: npx\n      args: ["-y", "@modelcontextprotocol/server-filesystem", "."]';
    const hasServers = lines
      .slice(existing.start + 1, existing.end)
      .some((line) => /^\s+servers\s*:/.test(line));
    const toInsert = hasServers ? itemBlock : `  servers:\n${itemBlock}`;
    lines.splice(existing.end, 0, toInsert);
    const next = lines.join("\n");
    const offset = lines.slice(0, existing.end).join("\n").length + (existing.end > 0 ? 1 : 0);
    return selectInsertedToken(next, offset, toInsert, snippet.selectToken);
  }

  // Special merge for `lifecycle.postCreate` when `lifecycle:` already exists
  if (existing && snippet.section === "lifecycle") {
    const itemBlock =
      "    - name: Seed fixtures\n      command: ./scripts/seed.sh\n      timeout: 3m";
    const postIdx = lines.findIndex(
      (line, idx) => idx > existing.start && idx < existing.end && /^\s+postCreate\s*:/.test(line),
    );
    if (postIdx !== -1) {
      let insertAt = postIdx + 1;
      while (insertAt < existing.end) {
        const l = lines[insertAt];
        if (l.trim() !== "" && /^ {0,2}\S/.test(l)) break;
        insertAt += 1;
      }
      lines.splice(insertAt, 0, itemBlock);
      const next = lines.join("\n");
      const offset = lines.slice(0, insertAt).join("\n").length + 1;
      return selectInsertedToken(next, offset, itemBlock, snippet.selectToken);
    }
    const toInsert = `  postCreate:\n${itemBlock}`;
    lines.splice(existing.end, 0, toInsert);
    const next = lines.join("\n");
    const offset = lines.slice(0, existing.end).join("\n").length + 1;
    return selectInsertedToken(next, offset, toInsert, snippet.selectToken);
  }

  if (existing) {
    if (snippet.appendItem) {
      lines.splice(existing.end, 0, snippet.appendItem);
      const next = lines.join("\n");
      const offset = lines.slice(0, existing.end).join("\n").length + 1;
      return selectInsertedToken(next, offset, snippet.appendItem, snippet.selectToken);
    }
    // Section is singleton (e.g. `sandboxOptions`, `workspace`): focus the existing section line.
    const offset = lines.slice(0, existing.start).join("\n").length + (existing.start > 0 ? 1 : 0);
    return {
      content: source,
      selectionStart: offset,
      selectionEnd: offset + lines[existing.start].length,
    };
  }

  const trimmed = source.replace(/\s+$/, "");
  const prefix = trimmed ? `${trimmed}\n\n` : "";
  const next = `${prefix}${snippet.fullBlock}\n`;
  return selectInsertedToken(next, prefix.length, snippet.fullBlock, snippet.selectToken);
}

/**
 * Toggle `workspace` between shorthand string (`workspace: ./app`) and clone-mode
 * object (`workspace:\n  path: ./app\n  clone: true`).
 */
export function toggleWorkspaceCloneMode(source: string): EditTransformResult | null {
  const doc = parseDocument(source, { keepSourceTokens: true });
  if (doc.errors.length > 0 || !isMap(doc.contents)) return null;
  const pair = doc.contents.items.find(
    (item) => isPair(item) && isScalar(item.key) && item.key.value === "workspace",
  );
  if (!pair || !isPair(pair)) return null;

  const lines = source.split("\n");
  const range = findTopLevelSectionRange(lines, "workspace");
  if (!range) return null;

  let replacement: string;
  if (isScalar(pair.value) && typeof pair.value.value === "string") {
    const rawPath = pair.value.value;
    const formatted = /[:#{}[\],&*?|<>=!%@`]/.test(rawPath) ? JSON.stringify(rawPath) : rawPath;
    replacement = `workspace:\n  path: ${formatted}\n  clone: true`;
  } else if (isMap(pair.value)) {
    const pathPair = pair.value.items.find(
      (item) => isPair(item) && isScalar(item.key) && item.key.value === "path",
    );
    const clonePair = pair.value.items.find(
      (item) => isPair(item) && isScalar(item.key) && item.key.value === "clone",
    );
    const rawPath =
      pathPair && isPair(pathPair) && isScalar(pathPair.value) && typeof pathPair.value.value === "string"
        ? pathPair.value.value
        : "./app";
    const currentlyClone =
      clonePair && isPair(clonePair) && isScalar(clonePair.value) && clonePair.value.value === true;
    const formatted = /[:#{}[\],&*?|<>=!%@`]/.test(rawPath) ? JSON.stringify(rawPath) : rawPath;
    // If only `path` and `clone` exist and we're turning clone off, simplify to string form.
    if (currentlyClone && pair.value.items.length <= 2) {
      replacement = `workspace: ${formatted}`;
    } else {
      replacement = `workspace:\n  path: ${formatted}\n  clone: ${currentlyClone ? "false" : "true"}`;
    }
  } else {
    return null;
  }

  lines.splice(range.start, range.end - range.start, replacement);
  const content = lines.join("\n");
  const offset = lines.slice(0, range.start).join("\n").length + (range.start > 0 ? 1 : 0);
  return { content, selectionStart: offset, selectionEnd: offset + replacement.length };
}

/**
 * Format `sbxenv.yaml` with consistent 2-space indentation and canonical
 * top-level key ordering while preserving comments.
 */
export function formatSbxEnvYaml(source: string): { content: string } | { error: string } {
  const doc = parseDocument(source, { keepSourceTokens: true });
  if (doc.errors.length > 0) {
    return { error: doc.errors[0].message.split("\n")[0] ?? "Cannot format invalid YAML." };
  }
  if (isMap(doc.contents)) {
    const rank = new Map<string, number>(TOP_LEVEL_ORDER.map((k, i) => [k, i]));
    doc.contents.items.sort((a, b) => {
      const ka =
        isPair(a) && isScalar(a.key) && typeof a.key.value === "string" ? a.key.value : "";
      const kb =
        isPair(b) && isScalar(b.key) && typeof b.key.value === "string" ? b.key.value : "";
      const ra = rank.get(ka) ?? 999;
      const rb = rank.get(kb) ?? 999;
      if (ra !== rb) return ra - rb;
      return ka.localeCompare(kb);
    });
    // Ensure schemaVersion is quoted as `"1"` when it's numeric `1` or plain `1`.
    for (const item of doc.contents.items) {
      if (isPair(item) && isScalar(item.key) && item.key.value === "schemaVersion" && isScalar(item.value)) {
        if (item.value.value === 1 || item.value.value === "1") {
          item.value.value = "1";
          item.value.type = "QUOTE_DOUBLE";
        }
      }
    }
  }
  const formatted = doc.toString({ indent: 2, lineWidth: 0 });
  return { content: formatted.endsWith("\n") ? formatted : `${formatted}\n` };
}

/** Smart YAML Enter: preserve indent, indent after `key:`, and continue `- ` lists. */
export function applySmartIndent(
  source: string,
  selectionStart: number,
  selectionEnd: number,
): EditTransformResult {
  const lineStart = source.lastIndexOf("\n", selectionStart - 1) + 1;
  const beforeCursorOnLine = source.slice(lineStart, selectionStart);
  const leading = /^\s*/.exec(beforeCursorOnLine)?.[0] ?? "";
  const trimmed = beforeCursorOnLine.trim();

  // If the user pressed Enter on a bare `- ` list item, clear the dash and stay at indent.
  if (trimmed === "-" && selectionStart === selectionEnd) {
    const next = `${source.slice(0, lineStart)}${leading}${source.slice(selectionEnd)}`;
    const pos = lineStart + leading.length;
    return { content: next, selectionStart: pos, selectionEnd: pos };
  }

  let nextIndent = leading;
  const withoutComment = trimmed.replace(/\s+#.*$/, "");

  if (/^-\s+\S.*:\s*$/.test(withoutComment)) {
    // e.g. `  - source: ` or `  - args:` -> indent inside the sequence object
    nextIndent = `${leading}    `;
  } else if (/^-\s+\S/.test(withoutComment)) {
    // e.g. `  - sandbox: 3000` -> align next property with `sandbox`
    const hasColon = /^-\s+[^:]+:\s*\S/.test(withoutComment);
    nextIndent = hasColon ? `${leading}  ` : `${leading}- `;
  } else if (withoutComment.endsWith(":") || withoutComment.endsWith("|") || withoutComment.endsWith(">")) {
    nextIndent = `${leading}  `;
  }

  const insertion = `\n${nextIndent}`;
  const content = `${source.slice(0, selectionStart)}${insertion}${source.slice(selectionEnd)}`;
  const cursor = selectionStart + insertion.length;
  return { content, selectionStart: cursor, selectionEnd: cursor };
}

/** Indent or outdent the current line / selected lines by 2 spaces. */
export function applyTabIndent(
  source: string,
  selectionStart: number,
  selectionEnd: number,
  outdent: boolean,
): EditTransformResult {
  if (selectionStart === selectionEnd && !outdent) {
    const content = `${source.slice(0, selectionStart)}  ${source.slice(selectionEnd)}`;
    return { content, selectionStart: selectionStart + 2, selectionEnd: selectionStart + 2 };
  }

  const blockStart = source.lastIndexOf("\n", selectionStart - 1) + 1;
  const lineEndIdx = source.indexOf("\n", selectionEnd);
  const blockEnd = lineEndIdx === -1 ? source.length : lineEndIdx;
  const block = source.slice(blockStart, blockEnd);
  const lines = block.split("\n");

  let firstDelta = 0;
  let totalDelta = 0;
  const updated = lines.map((line, index) => {
    if (outdent) {
      const removed = line.startsWith("  ") ? 2 : line.startsWith(" ") || line.startsWith("\t") ? 1 : 0;
      if (index === 0) firstDelta = -removed;
      totalDelta -= removed;
      return line.slice(removed);
    }
    if (index === 0) firstDelta = 2;
    totalDelta += 2;
    return `  ${line}`;
  });

  const content = `${source.slice(0, blockStart)}${updated.join("\n")}${source.slice(blockEnd)}`;
  return {
    content,
    selectionStart: Math.max(blockStart, selectionStart + firstDelta),
    selectionEnd: Math.max(blockStart, selectionEnd + totalDelta),
  };
}

/** Toggle `# ` line comments on the current line or selected lines. */
export function toggleLineComment(
  source: string,
  selectionStart: number,
  selectionEnd: number,
): EditTransformResult {
  const blockStart = source.lastIndexOf("\n", selectionStart - 1) + 1;
  const lineEndIdx = source.indexOf("\n", selectionEnd);
  const blockEnd = lineEndIdx === -1 ? source.length : lineEndIdx;
  const lines = source.slice(blockStart, blockEnd).split("\n");

  const nonEmpty = lines.filter((line) => line.trim().length > 0);
  const allCommented = nonEmpty.length > 0 && nonEmpty.every((line) => /^\s*#/.test(line));

  let firstDelta = 0;
  let totalDelta = 0;
  const updated = lines.map((line, index) => {
    if (line.trim().length === 0) return line;
    if (allCommented) {
      const match = /^(\s*)#\s?/.exec(line);
      if (!match) return line;
      const removed = match[0].length - match[1].length;
      if (index === 0) firstDelta = -removed;
      totalDelta -= removed;
      return `${match[1]}${line.slice(match[0].length)}`;
    }
    const indent = /^\s*/.exec(line)?.[0] ?? "";
    if (index === 0) firstDelta = 2;
    totalDelta += 2;
    return `${indent}# ${line.slice(indent.length)}`;
  });

  const content = `${source.slice(0, blockStart)}${updated.join("\n")}${source.slice(blockEnd)}`;
  return {
    content,
    selectionStart: Math.max(blockStart, selectionStart + firstDelta),
    selectionEnd: Math.max(blockStart, selectionEnd + totalDelta),
  };
}

/** Compute the character offset at the start of a 1-based line (and optional 1-based col). */
export function offsetForLineCol(source: string, line: number, col = 1): number {
  const lines = source.split("\n");
  const targetLine = Math.max(1, Math.min(line, lines.length));
  let offset = 0;
  for (let i = 0; i < targetLine - 1; i += 1) {
    offset += lines[i].length + 1;
  }
  return offset + Math.max(0, Math.min(col - 1, lines[targetLine - 1]?.length ?? 0));
}
