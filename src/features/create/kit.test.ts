import { describe, expect, it } from "vite-plus/test";
import { toKitOption, type Catalog, type Provider } from "../../domain/catalog";
import { mixinVersionLabel } from "./components/MixinVersionPicker";
import {
  applyProviderRefreshes,
  argumentValue,
  isCompatibleMixin,
  isRecommendedAgent,
  kitLabel,
  mixinIdentity,
  previewTemplate,
  resolvedArguments,
  sameMixin,
  sortAgents,
  transferInputs,
  validateAdditionalWorkspaceTarget,
  validateKitInputs,
  validateTemplateName,
  validateTemplateSavePath,
  validateWorkspaceHostPath,
  type KitArguments,
  type KitOption,
} from "./kit";

const mixin: KitOption = {
  id: "node-1",
  name: "node",
  displayName: "Node.js / PNPM",
  source: "git+https://github.com/team/tools.git#ref=111&dir=node",
  providerId: "tools",
  reference: "v1",
  description: "",
  schemaVersion: 3,
  kind: "mixin",
  requiredAgent: null,
  arguments: [],
};
const newer = { ...mixin, id: "node-2", source: mixin.source.replace("111", "222") };

const provider = (id: string): Provider => ({
  id,
  label: id,
  kind: "github",
  repository: `team/${id}`,
  reference: "",
  enabled: true,
});

describe("kit labels", () => {
  it("prefers a provider display name without changing kit identity", () => {
    expect(kitLabel(mixin)).toBe("Node.js / PNPM");
    expect(kitLabel({ ...mixin, displayName: null })).toBe("node");
    expect(mixinIdentity(mixin)).toContain(":node:");
  });

  it("borrows the discovered label when a saved record predates labels", () => {
    const saved = { ...mixin, displayName: null, source: mixin.source.replace("111", "000") };
    expect(kitLabel(saved, mixin)).toBe("Node.js / PNPM");
    expect(kitLabel(saved)).toBe("node");
  });
});

describe("per-provider fresh kits", () => {
  it("replaces only the refreshed provider's kits and warnings", () => {
    const staleAgent = {
      ...mixin,
      id: "agent-old",
      name: "agent",
      providerId: "tools",
      kind: "workload" as const,
    };
    const healthy = { ...mixin, id: "node", providerId: "other" };
    const builtin = {
      ...mixin,
      id: "builtin:claude",
      name: "claude",
      providerId: "builtin",
      kind: "workload" as const,
    };
    const freshAgent = { ...staleAgent, id: "agent-new" };
    const cached: Catalog = {
      kits: [builtin, staleAgent, healthy],
      warnings: ["tools: old failure", "other / spec.yaml: keep me", "unrelated warning"],
    };
    const fresh: Catalog = {
      kits: [freshAgent],
      warnings: ["tools / spec.yaml: new warning"],
    };

    const merged = applyProviderRefreshes(cached, [{ provider: provider("tools"), catalog: fresh }]);

    expect(merged.kits.map((kit) => kit.id)).toEqual(["node", "agent-new", "builtin:claude"]);
    expect(merged.warnings).toEqual([
      "other / spec.yaml: keep me",
      "unrelated warning",
      "tools / spec.yaml: new warning",
    ]);
  });

  it("keeps the cached catalog when no provider was refreshed", () => {
    const cached: Catalog = { kits: [mixin], warnings: [] };
    expect(applyProviderRefreshes(cached, [])).toBe(cached);
  });
});

describe("mixin version labels", () => {
  const legacy = { ...mixin, reference: null };

  it("prefers the saved reference over any discovered candidate", () => {
    expect(mixinVersionLabel(mixin, [{ ...mixin, reference: "v2" }])).toBe("v1");
  });

  it("labels a saved commit with the release discovery resolved from the same source", () => {
    expect(mixinVersionLabel(legacy, [newer, mixin])).toBe("v1");
  });

  it("keeps the short commit when discovery resolved a different source", () => {
    const pinned = {
      ...legacy,
      source: "git+https://github.com/team/tools.git#ref=0bdc64f&dir=node",
    };
    expect(mixinVersionLabel(pinned, [newer, mixin])).toBe("commit 0bdc64f");
  });
});

describe("changing one mixin release", () => {
  it("distinguishes releases from unrelated kits and incompatible formats", () => {
    const agent: KitOption = { ...mixin, kind: "workload", name: "shell" };
    expect(sameMixin(mixin, newer)).toBe(true);
    expect(sameMixin(mixin, { ...newer, providerId: "another" })).toBe(false);
    expect(sameMixin(mixin, { ...newer, source: newer.source + "-other" })).toBe(false);
    expect(isCompatibleMixin(newer, agent)).toBe(true);
    expect(isCompatibleMixin({ ...newer, schemaVersion: 2 }, agent)).toBe(false);
    expect(isCompatibleMixin({ ...newer, requiredAgent: "codex" }, agent)).toBe(false);
  });

  it("keeps compatible answers, applies new defaults and requires new answers before saving", () => {
    const input = { description: "", required: true, default: null, choices: [], pattern: null };
    const release = {
      ...newer,
      arguments: [
        { ...input, name: "folder" },
        { ...input, name: "version", choices: ["22", "24"], default: "24" },
        { ...input, name: "registry" },
      ],
    };
    expect(mixinIdentity(mixin)).toBe(mixinIdentity(newer));
    const values = transferInputs(
      { "node-1": { folder: "project", version: "18", obsolete: "yes" }, git: { ssh: "yes" } },
      mixin,
      release,
    );
    expect(values).toEqual({ "node-2": { folder: "project" }, git: { ssh: "yes" } });
    expect(validateKitInputs([release], values, new Map()).inputValid).toBe(false);
    values[release.id].registry = "local";
    expect(validateKitInputs([release], values, new Map()).inputValid).toBe(true);
    expect(resolvedArguments([release], values)[release.id]).toEqual({
      folder: "project",
      version: "24",
      registry: "local",
    });
  });
});

describe("kit argument patterns", () => {
  const patternKit: KitOption = {
    ...mixin,
    arguments: [
      {
        name: "version",
        description: "",
        required: false,
        default: "v22",
        choices: [],
        pattern: "^$|^v[0-9]+(\\.[0-9]+)*$",
      },
      {
        name: "optional",
        description: "",
        required: false,
        default: null,
        choices: [],
        pattern: "^v[0-9]+$",
      },
    ],
  };

  const [version, optional] = patternKit.arguments;
  const accepted = new Map([[version, { value: "v22", matches: true }]]);

  it("checks defaults but omits optional blanks without a default", () => {
    const values: KitArguments = { [patternKit.id]: {} };
    const initial = validateKitInputs([patternKit], values, new Map());
    expect(initial.inputValid).toBe(false);
    expect(initial.pending).toEqual([{ argument: version, pattern: version.pattern, value: "v22" }]);
    expect(validateKitInputs([patternKit], values, accepted).inputValid).toBe(true);
    expect(resolvedArguments([patternKit], values)[patternKit.id]).not.toHaveProperty("optional");

    values[patternKit.id].optional = "";
    expect(validateKitInputs([patternKit], values, accepted).pending).toEqual([]);
    expect(resolvedArguments([patternKit], values)[patternKit.id]).not.toHaveProperty("optional");
    values[patternKit.id].version = "";
    expect(validateKitInputs([patternKit], values, accepted).pending).toMatchObject([{ value: "" }]);
  });

  it("keeps unchanged checks and blocks review for a rejected optional value", () => {
    const values = { [patternKit.id]: { optional: "1.2.3" } };
    const pending = validateKitInputs([patternKit], values, accepted);
    expect(pending.pending).toEqual([{ argument: optional, pattern: optional.pattern, value: "1.2.3" }]);
    const results = new Map(accepted).set(optional, { value: "1.2.3", matches: false });
    const rejected = validateKitInputs([patternKit], values, results);
    expect(rejected.inputValid).toBe(false);
    expect(rejected.byKit.get(patternKit)?.issue).toBe("invalid");
    expect(rejected.byKit.get(patternKit)?.fields[1].validation.state).toBe("invalid");
  });

  it("rechecks a transferred value against the new release's pattern", () => {
    const release = { ...newer, arguments: [{ ...version, pattern: "^v24$" }] };
    const next = validateKitInputs([release], {}, accepted);
    expect(next.inputValid).toBe(false);
    expect(next.pending).toMatchObject([{ pattern: "^v24$", value: "v22" }]);
  });
});

describe("recommended agent", () => {
  const shell: KitOption = {
    ...mixin,
    id: "builtin:shell",
    name: "shell",
    source: "shell",
    providerId: "builtin",
    kind: "workload",
  };
  const claude: KitOption = {
    ...shell,
    id: "builtin:claude",
    name: "claude",
    source: "claude",
  };

  it("leads the agent list with the built-in shell workload", () => {
    const agents = [claude, shell];
    expect(sortAgents(agents).map((kit) => kit.name)).toEqual(["shell", "claude"]);
    expect(agents.map((kit) => kit.name)).toEqual(["claude", "shell"]);
  });

  it("only marks the built-in shell workload, not same-named provider kits", () => {
    expect(isRecommendedAgent(shell)).toBe(true);
    expect(isRecommendedAgent(claude)).toBe(false);
    expect(isRecommendedAgent({ ...shell, providerId: "tools" })).toBe(false);
    expect(isRecommendedAgent({ ...shell, source: "git+https://example.test/shell" })).toBe(false);
  });
});

describe("review validation and YAML preview", () => {
  const shell: KitOption = {
    ...mixin,
    id: "builtin:shell",
    name: "shell",
    source: "shell",
    providerId: "builtin",
    kind: "workload",
  };

  it("validates template names with the backend environment-name rules", () => {
    expect(validateTemplateName("web-app")).toBeNull();
    expect(validateTemplateName("app.v2")).toBeNull();
    expect(validateTemplateName("my_app")).toBeNull();
    expect(validateTemplateName("a")).toBeNull();
    expect(validateTemplateName("my-app-")).toBeNull();
    expect(validateTemplateName("a..b")).toBeNull();
    expect(validateTemplateName("default")).toBeNull();
    expect(validateTemplateName("a".repeat(128))).toBeNull();
    expect(validateTemplateName("")).toMatch(/Enter a template name/);
    expect(validateTemplateName("my app")).toMatch(/Spaces/);
    expect(validateTemplateName("-app")).toMatch(/Start with a letter or number/);
    expect(validateTemplateName("app/name")).toMatch(/Use only letters/);
    expect(validateTemplateName("a".repeat(129))).toMatch(/128 characters/);
  });

  it("validates host workspace paths and container targets", () => {
    expect(validateWorkspaceHostPath("/home/user/app")).toBeNull();
    expect(validateWorkspaceHostPath("C:\\Users\\app")).toBeNull();
    expect(validateWorkspaceHostPath("")).toMatch(/Choose a folder/);
    expect(validateWorkspaceHostPath("./relative")).toMatch(/absolute/);

    expect(validateAdditionalWorkspaceTarget("")).toBeNull();
    expect(validateAdditionalWorkspaceTarget("/workspace/libs")).toBeNull();
    expect(validateAdditionalWorkspaceTarget("workspace/libs")).toMatch(/starting with \//);
    expect(validateAdditionalWorkspaceTarget("/workspace:ro")).toMatch(/without ':'/);
  });

  it("validates an optional template save path against the shared absolute-path rule", () => {
    expect(validateTemplateSavePath("")).toBeNull();
    expect(validateTemplateSavePath("   ")).toBeNull();
    expect(validateTemplateSavePath("/home/user/templates/app.yaml")).toBeNull();
    expect(validateTemplateSavePath("C:\\Users\\app\\app.yaml")).toBeNull();
    expect(validateTemplateSavePath("\\\\server\\share\\app.yaml")).toBeNull();
    expect(validateTemplateSavePath("relative/path.yaml")).toMatch(
      /Enter an absolute template file path/,
    );
  });

  it("renders mountless, clone, and additionalWorkspaces in YAML preview", () => {
    const mountless = previewTemplate({
      name: "scratch",
      workspace: "",
      agent: shell,
      mixins: [],
      arguments: {},
    });
    expect(mountless).not.toContain("workspace");

    const multi = previewTemplate({
      name: "multi-repo",
      workspace: "/home/user/web",
      workspaceClone: true,
      additionalWorkspaces: [
        { path: "/home/user/shared", target: "/workspace/libs", readOnly: true },
        { path: "/home/user/docs", target: "", readOnly: false },
      ],
      agent: shell,
      mixins: [],
      arguments: {},
    });
    expect(multi).toContain('workspace:\n  path: "/home/user/web"\n  clone: true\n');
    expect(multi).toContain(
      'additionalWorkspaces:\n  - path: "/home/user/shared"\n    target: "/workspace/libs"\n    readOnly: true\n  - path: "/home/user/docs"\n',
    );

    const extraOnly = previewTemplate({
      name: "extra-only",
      workspace: "",
      additionalWorkspaces: [
        { path: "/home/user/shared", target: "/workspace/libs", readOnly: true },
      ],
      agent: shell,
      mixins: [],
      arguments: {},
    });
    expect(extraOnly).not.toMatch(/^workspace:/m);
    expect(extraOnly).toContain(
      'additionalWorkspaces:\n  - path: "/home/user/shared"\n    target: "/workspace/libs"\n    readOnly: true\n',
    );
  });
});

const argument = (name: string, required = false, defaultValue: string | null = null) => ({
  name,
  description: "",
  required,
  default: defaultValue,
  choices: [],
});

const hostile = toKitOption({
  id: "provider:github.com/acme/kits/browser",
  name: "Browser",
  display_name: null,
  description: "",
  source: "github.com/acme/kits/browser",
  schema_version: 3,
  kind: "workload",
  provider_id: "provider",
  required_agent: null,
  arguments: [
    argument("model", true),
    argument("constructor", true),
    argument("__proto__"),
    argument("toString"),
  ],
})!;

const hostileArgument = (name: string) => hostile.arguments.find((entry) => entry.name === name)!;

describe("prototype-colliding argument names", () => {
  it("reads only own answers, never inherited Object.prototype members", () => {
    const values = { [hostile.id]: { model: "gpt" } };
    expect(argumentValue(values, hostile, hostileArgument("model"))).toBe("gpt");
    for (const name of ["constructor", "__proto__", "toString"]) {
      expect(argumentValue(values, hostile, hostileArgument(name))).toBe("");
    }
  });

  it("keeps an explicitly entered value for a colliding name", () => {
    // Object.fromEntries defines own properties for these keys, which is how JSON.parse represents a saved template's arguments.
    const values = {
      [hostile.id]: Object.fromEntries([
        ["model", "gpt"],
        ["constructor", "typed"],
        ["__proto__", "entered"],
      ]),
    };
    expect(argumentValue(values, hostile, hostileArgument("constructor"))).toBe("typed");
    expect(argumentValue(values, hostile, hostileArgument("__proto__"))).toBe("entered");
  });

  it("validates and previews without turning inherited members into answers", () => {
    const values = { [hostile.id]: { model: "gpt" } };
    expect(() => validateKitInputs([hostile], values, new Map())).not.toThrow();
    // The required constructor has no own answer, so the step stays invalid instead of accepting the inherited function.
    expect(validateKitInputs([hostile], values, new Map()).inputValid).toBe(false);
    const resolved = resolvedArguments([hostile], values);
    expect(resolved[hostile.id]).toEqual({ model: "gpt", constructor: "" });
    const preview = previewTemplate({
      name: "demo",
      workspace: "",
      agent: hostile,
      mixins: [],
      arguments: resolved,
    });
    expect(preview).toContain('"model": "gpt"');
    expect(preview).not.toContain("[object Object]");
    expect(preview).not.toContain("function");
  });

  it("carries only own answers when switching kit versions", () => {
    const values = { [hostile.id]: { model: "gpt" } };
    const next = transferInputs(values, hostile, { ...hostile, id: "browser-2" });
    expect(next["browser-2"]).toEqual({ model: "gpt" });
  });
});

describe("schema-v2 argument names", () => {
  const hyphenated = toKitOption({
    id: "provider:github.com/acme/kits/hyphenated",
    name: "Hyphenated",
    display_name: null,
    description: "",
    source: "github.com/acme/kits/hyphenated",
    schema_version: 2,
    kind: "mixin",
    provider_id: "provider",
    required_agent: null,
    arguments: [
      argument("api-key", true),
      argument("two--hyphens", false, "x"),
    ],
  })!;

  it("validates and previews names the schema-v2 grammar allows", () => {
    const values = { [hyphenated.id]: { "api-key": "secret" } };
    expect(argumentValue(values, hyphenated, hyphenated.arguments[0])).toBe("secret");
    expect(validateKitInputs([hyphenated], values, new Map()).inputValid).toBe(true);
    const preview = previewTemplate({
      name: "demo",
      workspace: "",
      agent: hyphenated,
      mixins: [],
      arguments: resolvedArguments([hyphenated], values),
    });
    expect(preview).toContain('"api-key": "secret"');
    expect(preview).toContain('"two--hyphens": "x"');
  });
});
