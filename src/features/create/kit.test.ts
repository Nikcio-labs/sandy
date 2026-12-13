import { describe, expect, it } from "vite-plus/test";
import type { Catalog, Provider } from "../../domain/catalog";
import { mixinVersionLabel } from "./components/MixinVersionPicker";
import {
  applyProviderRefreshes,
  argumentIssue,
  argumentValidation,
  argumentsAreValid,
  isCompatibleMixin,
  isRecommendedAgent,
  kitArgumentsValid,
  kitInputIssue,
  kitLabel,
  mixinIdentity,
  previewTemplate,
  resolvedArguments,
  sameMixin,
  sortAgents,
  transferInputs,
  validateAdditionalWorkspaceTarget,
  validateTemplateName,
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
    expect(kitArgumentsValid(release, values)).toBe(false);
    expect(argumentsAreValid([release], values)).toBe(false);
    values[release.id].registry = "local";
    expect(kitArgumentsValid(release, values)).toBe(true);
    expect(argumentsAreValid([release], values)).toBe(true);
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
        name: "malformed",
        description: "",
        required: false,
        default: "",
        choices: [],
        pattern: "(?<",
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

  it("matches the provider pattern against the whole value", () => {
    const argument = patternKit.arguments[0];
    expect(argumentIssue(argument, "v22.1")).toBeNull();
    expect(argumentIssue(argument, "")).toBeNull();
    expect(argumentValidation(argument, "").state).toBe("neutral");
    expect(argumentIssue(argument, "1.2.3")).toBe("invalid");
    expect(argumentValidation(argument, "1.2.3")).toEqual({
      state: "invalid",
      message: "Use a value that matches this setting’s pattern.",
    });
    expect(argumentValidation(argument, "v22")).toEqual({ state: "valid" });
  });

  it("ignores patterns the browser cannot compile instead of blocking every value", () => {
    const malformed = patternKit.arguments[1];
    expect(argumentIssue(malformed, "anything")).toBeNull();
    expect(argumentValidation(malformed, "anything").state).toBe("valid");
  });

  it("treats a blank optional value without a default as omitted", () => {
    const optional = patternKit.arguments[2];
    const values: KitArguments = { [patternKit.id]: {} };
    expect(argumentIssue(optional, "")).toBeNull();
    expect(argumentValidation(optional, "")).toEqual({ state: "neutral" });
    expect(kitArgumentsValid(patternKit, values)).toBe(true);
    expect(kitInputIssue(patternKit, values)).toBeNull();
    expect(resolvedArguments([patternKit], values)[patternKit.id]).not.toHaveProperty("optional");

    values[patternKit.id].optional = "";
    expect(resolvedArguments([patternKit], values)[patternKit.id]).not.toHaveProperty("optional");
  });

  it("still validates explicit values and defaults for optional arguments", () => {
    const optional = patternKit.arguments[2];
    expect(argumentIssue(optional, "1.2.3")).toBe("invalid");
    expect(argumentIssue(optional, "v22")).toBeNull();

    const defaulted: KitOption = {
      ...patternKit,
      arguments: [{ ...optional, default: "1.2.3" }],
    };
    const values: KitArguments = { [defaulted.id]: {} };
    expect(kitArgumentsValid(defaulted, values)).toBe(false);
    expect(kitInputIssue(defaulted, values)).toBe("invalid");
  });

  it("blocks saving and names the invalid input", () => {
    const values = { [patternKit.id]: { version: "1.2.3" } };
    expect(kitArgumentsValid(patternKit, values)).toBe(false);
    expect(kitInputIssue(patternKit, values)).toBe("invalid");
    values[patternKit.id].version = "v22.1";
    expect(kitArgumentsValid(patternKit, values)).toBe(true);
    expect(kitInputIssue(patternKit, values)).toBeNull();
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
