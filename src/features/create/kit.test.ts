import { describe, expect, it } from "vite-plus/test";
import type { Catalog, Provider } from "../../domain/catalog";
import { mixinVersionLabel } from "./components/MixinVersionPicker";
import {
  applyProviderRefreshes,
  argumentsAreValid,
  isCompatibleMixin,
  isRecommendedAgent,
  resolvedArguments,
  sameMixin,
  sortAgents,
  transferInputs,
  type KitOption,
} from "./kit";

const mixin: KitOption = {
  id: "node-1",
  name: "node",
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
    const input = { description: "", required: true, default: null, choices: [] };
    const release = {
      ...newer,
      arguments: [
        { ...input, name: "folder" },
        { ...input, name: "version", choices: ["22", "24"], default: "24" },
        { ...input, name: "registry" },
      ],
    };
    const values = transferInputs(
      { "node-1": { folder: "project", version: "18", obsolete: "yes" }, git: { ssh: "yes" } },
      mixin,
      release,
    );
    expect(values).toEqual({ "node-2": { folder: "project" }, git: { ssh: "yes" } });
    expect(argumentsAreValid([release], values)).toBe(false);
    values[release.id].registry = "local";
    expect(argumentsAreValid([release], values)).toBe(true);
    expect(resolvedArguments([release], values)[release.id]).toEqual({
      folder: "project",
      version: "24",
      registry: "local",
    });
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
