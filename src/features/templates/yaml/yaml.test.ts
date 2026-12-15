import { describe, expect, it } from "vite-plus/test";
import {
  ANALYSIS_DEPTH_MESSAGE,
  MAX_ANALYSIS_DEPTH,
  analyzeSbxEnvYaml,
  type SbxEnvAnalysis,
  type YamlDiagnostic,
} from "./analyze";
import { getCursorFieldInfo, getYamlCompletions } from "./autocomplete";
import { tokenizeYamlLine } from "./highlight";
import {
  applyLineEnding,
  applySmartIndent,
  applyTabIndent,
  detectLineEnding,
  formatSbxEnvYaml,
  insertSbxSnippet,
  normalizeLineEndings,
  offsetForLineCol,
  toggleLineComment,
  toggleWorkspaceCloneMode,
} from "./utilities";

describe("sbxenv.yaml analyzer and schema validation", () => {
  it("accepts a comprehensive valid sbxenv.yaml with expressions, args, ports, secrets, mcp, and lifecycle", () => {
    const yaml = `
schemaVersion: "1"
name: web-app
agent: claude
entrypoint: ["/bin/sh", "-c"]
cmd: ["echo ready"]
args:
  channel:
    default: stable
    description: Release channel
    enum:
      - stable
      - beta
  cpus:
    default: "4"
    pattern: "[1-9][0-9]*"
workspace:
  path: ./web-app
  clone: true
additionalWorkspaces:
  - path: ../shared
    target: /workspace/shared
    readOnly: true
kits:
  - docker.io/sbx/playwright:1.61.1
  - source: ./kits/tool
    args:
      version: \${{ env.args.channel }}
mounts:
  /home/agent/history: ./history
env:
  RELEASE_CHANNEL: \${{ env.args.channel }}
sandboxOptions:
  cpus: \${{ env.args.cpus }}
  memory: 8g
  pullPolicy: always
  skills: readonly
  display: false
  gpu: false
ports:
  - sandbox: 3000
    host: 3000
    protocol: tcp4
secrets:
  anthropic:
    ref: op://Private/Anthropic/api-key
    refresh: 55m
  github:
    command: gh auth token
    snapshot: true
bindings:
  github:
    apiKey:
      domains:
        - api.github.com
registries:
  ghcr.io:
    secret:
      command: gh auth token
mcp:
  servers:
    - name: docs
      url: https://mcp.example.com/mcp
    - name: fs
      command: npx
      args: ["-y", "@modelcontextprotocol/server-filesystem", "."]
lifecycle:
  initialize:
    - name: Prepare
      command: ./scripts/init.sh
      workdir: \${{ env.fileDir }}
      timeout: 5m
  postCreate:
    - command: ./scripts/seed.sh
      timeout: 90s
  preRemove:
    - command: ./scripts/archive.sh
`.trimStart();

    const result = analyzeSbxEnvYaml(yaml);
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
    expect(result.summary.agent).toBe("claude");
    expect(result.summary.workspace).toBe("./web-app");
    expect(result.summary.workspaceClone).toBe(true);
    expect(result.summary.additionalWorkspaces).toHaveLength(1);
    expect(result.summary.kits).toEqual(["docker.io/sbx/playwright:1.61.1", "./kits/tool"]);
    expect(result.summary.ports).toHaveLength(1);
    expect(result.summary.argsCount).toBe(2);
    expect(result.summary.secretsCount).toBe(2);
    expect(result.summary.lifecycleCount).toBe(3);
    expect(result.summary.mcpServers).toEqual(["docs", "fs"]);
  });

  it("accepts a UTF-8 BOM stream signature from Windows editors", () => {
    const yaml =
      '\uFEFFschemaVersion: "1"\nname: bom-app\nagent: shell\nworkspace: ./app\n';
    const result = analyzeSbxEnvYaml(yaml);
    expect(result.errorCount).toBe(0);
    expect(result.warningCount).toBe(0);
    expect(result.summary.agent).toBe("shell");
    expect(result.summary.name).toBe("bom-app");
    expect(result.summary.workspace).toBe("./app");
  });

  it("flags unknown properties with typo quick-fixes and enforces schema rules", () => {
    const yaml = [
      "schemaVersion: 1",
      "agent: claude",
      "sandbxOptions:",
      "  cpus: 2",
      "ports:",
      "  - sandbox: 70000",
      "    protocol: http",
      "",
    ].join("\n");

    const result = analyzeSbxEnvYaml(yaml);
    const schemaWarn = result.diagnostics.find((d) => d.path === "schemaVersion");
    expect(schemaWarn?.severity).toBe("warning");
    expect(schemaWarn?.fix?.label).toBe('Quote as "1"');
    expect(schemaWarn!.fix!.apply(yaml)).toContain('schemaVersion: "1"');

    const typoErr = result.diagnostics.find((d) => d.path === "sandbxOptions");
    expect(typoErr?.severity).toBe("error");
    expect(typoErr?.message).toContain("sandboxOptions");
    expect(typoErr?.fix?.label).toBe('Rename to "sandboxOptions"');
    expect(typoErr!.fix!.apply(yaml)).toContain("sandboxOptions:");

    expect(result.diagnostics.some((d) => d.path === "ports[0].sandbox")).toBe(true);
    expect(result.diagnostics.some((d) => d.path === "ports[0].protocol")).toBe(true);
  });

  it("validates args, secrets, mcp, and expression rules with quick-fixes", () => {
    const yaml = [
      'schemaVersion: "1"',
      "agent: claude",
      "args:",
      "  badArg:",
      "    default: a",
      "    required: true",
      "    enum: [a, b]",
      "    pattern: 'a|b'",
      "env:",
      "  MISSING: ${{ env.args.release }}",
      "  HOST_VAR: ${MY_HOST_VAR}",
      "secrets:",
      "  api:",
      "    value: super-secret",
      "  snap:",
      "    command: gh auth token",
      "    snapshot: true",
      "    refresh: 55m",
      "mcp:",
      "  servers:",
      "    - name: broken",
      "      url: https://example.com",
      "      command: npx",
      "",
    ].join("\n");

    const result = analyzeSbxEnvYaml(yaml);
    const missingArg = result.diagnostics.find((d) => d.message.includes("release"));
    expect(missingArg?.severity).toBe("error");
    expect(missingArg?.fix?.label).toBe('Declare "release" in args');
    expect(missingArg!.fix!.apply(yaml)).toContain("  release:\n    required: true");

    expect(result.diagnostics.some((d) => d.message.includes("cannot set both `default` and `required`"))).toBe(true);
    expect(result.diagnostics.some((d) => d.message.includes("cannot use `enum` and `pattern`"))).toBe(true);
    expect(result.diagnostics.some((d) => d.severity === "warning" && d.path === "secrets.api.value")).toBe(true);
    expect(result.diagnostics.some((d) => d.severity === "error" && d.path === "secrets.snap.refresh")).toBe(true);
    expect(result.diagnostics.some((d) => d.severity === "error" && d.path === "mcp.servers[0]")).toBe(true);
    expect(result.diagnostics.some((d) => d.severity === "info" && d.path === "env.HOST_VAR")).toBe(true);
  });
});

describe("sbxenv.yaml analysis depth budget", () => {
  const nestedPortsDocument = (depth: number) =>
    `schemaVersion: "1"\nagent: shell\nports: ${"[".repeat(depth)}${"]".repeat(depth)}\n`;

  const isDepthDiagnostic = (diagnostic: YamlDiagnostic) =>
    diagnostic.message === ANALYSIS_DEPTH_MESSAGE;

  it("analyzes an over-deep pasted document without throwing and reports the nesting once", () => {
    // Chromium only overflows around 16,000 levels; a shallower fixture would pass without the fix.
    const yaml = nestedPortsDocument(20_000);
    const results: SbxEnvAnalysis[] = [];
    expect(() => {
      for (let run = 0; run < 10; run += 1) results.push(analyzeSbxEnvYaml(yaml));
    }).not.toThrow();

    expect(results).toHaveLength(10);
    for (const result of results) {
      expect(result.errorCount).toBeGreaterThanOrEqual(1);
      expect(result.diagnostics.filter(isDepthDiagnostic)).toHaveLength(1);
      // The depth budget short-circuits the walk, so no per-node diagnostic flood.
      expect(result.diagnostics.length).toBeLessThanOrEqual(4);
      expect(result.summary.validSyntax).toBe(false);
    }
  }, 30_000);

  it("accepts a document nested exactly at the budget and flags one level past it", () => {
    const atBudget = analyzeSbxEnvYaml(nestedPortsDocument(MAX_ANALYSIS_DEPTH));
    expect(atBudget.diagnostics.filter(isDepthDiagnostic)).toHaveLength(0);
    expect(atBudget.summary.validSyntax).toBe(true);

    const pastBudget = analyzeSbxEnvYaml(nestedPortsDocument(MAX_ANALYSIS_DEPTH + 1));
    expect(pastBudget.diagnostics.filter(isDepthDiagnostic)).toHaveLength(1);
    expect(pastBudget.errorCount).toBe(1);
    expect(pastBudget.summary.validSyntax).toBe(false);
  });

  it("keeps the parser's RESOURCE_EXHAUSTION error while still returning an analysis", () => {
    const yaml = nestedPortsDocument(20_000);
    let result: ReturnType<typeof analyzeSbxEnvYaml> | undefined;
    expect(() => {
      result = analyzeSbxEnvYaml(yaml);
    }).not.toThrow();
    expect(
      result!.diagnostics.some(
        (diagnostic) =>
          diagnostic.severity === "error" &&
          diagnostic.message.includes("Maximum call stack size exceeded"),
      ),
    ).toBe(true);
    expect(result!.diagnostics.filter(isDepthDiagnostic)).toHaveLength(1);
  }, 30_000);
});

describe("sbxenv.yaml autocomplete and field inspector", () => {
  /** Apply `insertText` over the range the module reports for `caret` in `doc`. */
  const acceptAt = (doc: string, caret: number, insertText: string) => {
    const result = getYamlCompletions(doc, caret);
    if (!result) return null;
    return {
      result,
      text: `${doc.slice(0, result.replaceFrom)}${insertText}${doc.slice(result.replaceTo)}`,
    };
  };

  it("suggests built-in agents, nested keys, enum values, expressions, and lifecycle vars", () => {
    const agentYaml = 'schemaVersion: "1"\nagent: cl';
    const agentComp = getYamlCompletions(agentYaml, agentYaml.length);
    expect(agentComp?.items.some((i) => i.label === "claude")).toBe(true);

    const optYaml = 'schemaVersion: "1"\nagent: claude\nsandboxOptions:\n  pullPolicy: ';
    const optComp = getYamlCompletions(optYaml, optYaml.length);
    expect(optComp?.items.map((i) => i.label)).toEqual(["always", "missing", "never"]);

    const nestedKeyYaml = 'schemaVersion: "1"\nagent: claude\nports:\n  - sandbox: 3000\n    ';
    const portComp = getYamlCompletions(nestedKeyYaml, nestedKeyYaml.length);
    const portKeys = portComp?.items.map((i) => i.label) ?? [];
    expect(portKeys).toContain("host");
    expect(portKeys).toContain("protocol");
    expect(portKeys).not.toContain("sandbox");

    const exprYaml = 'schemaVersion: "1"\nagent: claude\nargs:\n  envName:\n    default: dev\nenv:\n  APP: ${{ env.';
    const analysis = analyzeSbxEnvYaml(exprYaml);
    const exprComp = getYamlCompletions(exprYaml, exprYaml.length, analysis.declaredArgs);
    const exprLabels = exprComp?.items.map((i) => i.label) ?? [];
    expect(exprLabels).toContain("env.projectDir");
    expect(exprLabels).toContain("env.fileDir");
    expect(exprLabels).toContain("env.args.envName");

    const lcYaml = 'schemaVersion: "1"\nagent: claude\nlifecycle:\n  postCreate:\n    - command: echo $SBX_';
    const lcComp = getYamlCompletions(lcYaml, lcYaml.length);
    expect(lcComp?.items.some((i) => i.label === "$SBX_SANDBOX_NAME")).toBe(true);

    const info = getCursorFieldInfo(optYaml, optYaml.length);
    expect(info?.pathLabel).toBe("sandboxOptions.pullPolicy");
    expect(info?.defaultLabel).toBe('"always"');
  });

  it("replaces the whole value token when the caret sits mid-token", () => {
    const valueDoc = 'schemaVersion: "1"\nagent: claude';
    const valueCaret = valueDoc.indexOf("cla") + 3;
    const valueAccepted = acceptAt(valueDoc, valueCaret, "claude");
    expect(valueAccepted?.result.items.some((item) => item.label === "claude")).toBe(true);
    expect(valueAccepted!.result.replaceFrom).toBe(valueDoc.indexOf("claude"));
    expect(valueAccepted!.result.replaceTo).toBe(valueDoc.length);
    expect(valueAccepted?.text).toBe(valueDoc);

    const enumDoc = "sandboxOptions:\n  pullPolicy: always";
    const enumCaret = enumDoc.indexOf("al") + 2;
    const enumAccepted = acceptAt(enumDoc, enumCaret, "always");
    expect(enumAccepted?.result.items.map((item) => item.label)).toEqual(["always"]);
    expect(enumAccepted?.text).toBe(enumDoc);
  });

  it("consumes the closing quote of a quoted value and preserves a trailing comment", () => {
    const quoted = 'schemaVersion: "1"\nagent: "claude"';
    for (const caret of [quoted.indexOf("cla") + 3, quoted.length - 1]) {
      const accepted = acceptAt(quoted, caret, "claude");
      expect(accepted?.text).toBe('schemaVersion: "1"\nagent: claude');
    }

    const commented = "agent: claude # note";
    const commentedCaret = commented.indexOf("cla") + 3;
    expect(acceptAt(commented, commentedCaret, "claude")?.text).toBe("agent: claude # note");
  });

  it("replaces through the closing braces of an expression, keeping suffixes and comments", () => {
    const doc = 'workspace:\n  path: ${{ env.projectDir }}';
    const caret = doc.indexOf("pro") + 3;
    const accepted = acceptAt(doc, caret, "${{ env.projectDir }}");
    expect(accepted!.result.replaceTo).toBe(doc.indexOf("}}") + 2);
    expect(accepted?.text).toBe(doc);

    const suffixed = 'workspace:\n  path: ${{ env.projectDir }}/sub';
    expect(acceptAt(suffixed, caret, "${{ env.projectDir }}")?.text).toBe(suffixed);

    const commented = 'workspace:\n  path: ${{ env.projectDir }} # project root';
    expect(acceptAt(commented, caret, "${{ env.projectDir }}")?.text).toBe(commented);
  });

  it("consumes the rest of a lifecycle variable name", () => {
    const doc = "lifecycle:\n  postCreate:\n    - command: echo $SBX_SANDBOX_NAME";
    const caret = doc.indexOf("$SBX_SAN") + "$SBX_SAN".length;
    const accepted = acceptAt(doc, caret, "$SBX_SANDBOX_NAME");
    expect(accepted?.text).toBe(doc);

    const suffixed = `${doc}.txt`;
    expect(acceptAt(suffixed, caret, "$SBX_SANDBOX_NAME")?.text).toBe(suffixed);
  });

  it("declines key completions with the caret inside an existing key", () => {
    const doc = 'schemaVersion: "1"\nname: foo';
    const keyStart = doc.indexOf("name");
    expect(getYamlCompletions(doc, keyStart)).toBeNull();
    expect(getYamlCompletions(doc, keyStart + 2)).toBeNull();
    expect(getYamlCompletions(doc, keyStart + 4)).toBeNull();
    expect(getYamlCompletions('schemaVersion: "1"', 5)).toBeNull();

    const boundary = "nam";
    expect(
      getYamlCompletions(boundary, boundary.length)?.items.some((item) => item.label === "name"),
    ).toBe(true);
  });

  it("returns whole-token ranges and an idempotent acceptance for every caret position", () => {
    const doc = [
      'schemaVersion: "1"',
      "agent: claude # note",
      "sandboxOptions:",
      "  pullPolicy: always",
      "workspace:",
      "  path: ${{ env.projectDir }} # root",
      "lifecycle:",
      "  postCreate:",
      "    - command: echo $SBX_SANDBOX_NAME",
      "name: demo",
      "",
    ].join("\n");
    const boundary = /^(?:$|[\s#,\]}\n])/;

    for (let caret = 0; caret <= doc.length; caret += 1) {
      const result = getYamlCompletions(doc, caret);
      if (!result) continue;

      expect(result.replaceTo, `caret ${caret} range ends before the caret`).toBeGreaterThanOrEqual(
        caret,
      );
      expect(
        doc.slice(result.replaceTo),
        `caret ${caret} range ends mid-token`,
      ).toMatch(boundary);

      // Accepting replaces the entire token, so accepting the same item again at
      // the new caret must leave the document untouched.
      const item = result.items[0];
      const accepted = acceptAt(doc, caret, item.insertText)!;
      const acceptedCaret = result.replaceFrom + (item.cursorOffset ?? item.insertText.length);
      const again = getYamlCompletions(accepted.text, acceptedCaret);
      if (again?.items[0]?.insertText === item.insertText) {
        expect(
          acceptAt(accepted.text, acceptedCaret, item.insertText)?.text,
          `caret ${caret} acceptance is not idempotent`,
        ).toBe(accepted.text);
      }
    }
  });
});

describe("sbxenv.yaml highlighter and utilities", () => {
  it("tokenizes keys, scalars, comments, and expressions", () => {
    const tokens = tokenizeYamlLine("  API_URL: ${{ env.args.endpoint }} # dynamic");
    expect(tokens.some((t) => t.kind === "key" && t.text === "API_URL")).toBe(true);
    expect(tokens.some((t) => t.kind === "expr" && t.text === "${{ env.args.endpoint }}")).toBe(true);
    expect(tokens.some((t) => t.kind === "comment" && t.text === "# dynamic")).toBe(true);
  });

  it("inserts snippets, merges into existing sections, toggles clone mode, and formats canonically", () => {
    const base = 'ports:\n  - sandbox: 8080\nagent: claude\nschemaVersion: 1\nworkspace: ./app\n';
    const withPort = insertSbxSnippet(base, "port");
    expect(withPort?.content).toContain("sandbox: 8080\n  - sandbox: 3000");

    const cloned = toggleWorkspaceCloneMode(base);
    expect(cloned?.content).toContain("workspace:\n  path: ./app\n  clone: true");
    const uncloned = toggleWorkspaceCloneMode(cloned!.content);
    expect(uncloned?.content).toContain("workspace: ./app");

    const formatted = formatSbxEnvYaml(base);
    expect("content" in formatted).toBe(true);
    if ("content" in formatted) {
      expect(formatted.content.indexOf('schemaVersion: "1"')).toBe(0);
      expect(formatted.content.indexOf("agent: claude")).toBeLessThan(
        formatted.content.indexOf("workspace:"),
      );
    }
  });

  it("handles smart Enter indentation, Tab indent/outdent, and comment toggling", () => {
    const afterColon = applySmartIndent("sandboxOptions:", 15, 15);
    expect(afterColon.content).toBe("sandboxOptions:\n  ");

    const indented = applyTabIndent("foo: 1\nbar: 2", 0, 13, false);
    expect(indented.content).toBe("  foo: 1\n  bar: 2");
    const outdented = applyTabIndent(indented.content, 0, indented.content.length, true);
    expect(outdented.content).toBe("foo: 1\nbar: 2");

    const commented = toggleLineComment("  cpus: 4", 2, 9);
    expect(commented.content).toBe("  # cpus: 4");
    const uncommented = toggleLineComment(commented.content, 2, commented.content.length);
    expect(uncommented.content).toBe("  cpus: 4");
  });

  it("normalizes, detects, and reapplies line endings for textarea-safe editing", () => {
    expect(normalizeLineEndings("a\r\nb\rc\nd")).toBe("a\nb\nc\nd");
    expect(normalizeLineEndings("already\nlf")).toBe("already\nlf");
    expect(normalizeLineEndings("")).toBe("");

    expect(detectLineEnding("a\r\nb")).toBe("\r\n");
    expect(detectLineEnding("a\rb\rc")).toBe("\n");
    expect(detectLineEnding("a\nb")).toBe("\n");
    // Mixed files unify on CRLF as soon as any CRLF pair appears.
    expect(detectLineEnding("a\r\nb\nc")).toBe("\r\n");

    expect(applyLineEnding("a\nb\n", "\r\n")).toBe("a\r\nb\r\n");
    expect(applyLineEnding("a\nb\r\nc\r", "\r\n")).toBe("a\r\nb\r\nc\r\n");
    expect(applyLineEnding("a\r\nb\rc", "\n")).toBe("a\nb\nc");
    expect(applyLineEnding("x\ry", detectLineEnding("x\ry"))).toBe("x\ny");
  });

  it("edits normalized CRLF input at textarea offsets and never emits carriage returns", () => {
    const raw = 'schemaVersion: "1"\r\nagent: sh\r\nenv:\r\n  FOO: bar\r\n';
    const source = normalizeLineEndings(raw);

    const afterAgent = source.indexOf("agent: sh") + "agent: sh".length;
    expect(offsetForLineCol(source, 2, 1)).toBe(source.indexOf("agent:"));
    expect(offsetForLineCol(source, 3, 1)).toBe(source.indexOf("env:"));
    expect(offsetForLineCol(source, 4, 3)).toBe(source.indexOf("FOO: bar"));

    const enter = applySmartIndent(source, afterAgent, afterAgent);
    expect(enter.content).toContain("agent: sh\n\nenv:");
    expect(enter.content).not.toContain("\r");

    const tab = applyTabIndent(source, afterAgent, afterAgent, false);
    expect(tab.content).toContain("agent: sh  \n");
    expect(tab.content).not.toContain("\r");

    const commented = toggleLineComment(source, 0, source.length);
    expect(commented.content).not.toContain("\r");
    expect(commented.content.split("\n")[0]).toBe('# schemaVersion: "1"');
  });
});
