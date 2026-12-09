import { describe, expect, it } from "vite-plus/test";
import type { KitOption } from "./catalog";
import { newestMixinVersion, upgradeSavedMixins } from "./kit";

const agent = (overrides: Partial<KitOption> = {}): KitOption => ({
  id: "provider:agents/claude",
  name: "claude",
  description: "Agent",
  source: "agents/claude",
  schema_version: 3,
  kind: "workload",
  provider_id: "provider",
  required_agent: null,
  arguments: [],
  ...overrides,
});

const mixin = (overrides: Partial<KitOption> = {}): KitOption => ({
  id: "provider:mixins/github",
  name: "github",
  description: "Mixin",
  source: "mixins/github",
  schema_version: 3,
  kind: "mixin",
  provider_id: "provider",
  required_agent: null,
  arguments: [],
  ...overrides,
});

describe("newestMixinVersion", () => {
  it("prefers the highest compatible kit version of the same mixin", () => {
    const saved = mixin({ schema_version: 2 });
    const fresh = [
      mixin({ schema_version: 2, source: "mixins/github-old" }),
      mixin({ schema_version: 3, source: "mixins/github-new" }),
    ];
    expect(newestMixinVersion(saved, fresh, agent())).toEqual(fresh[1]);
  });

  it("stays on the agent's kit version when a newer one cannot combine with it", () => {
    const saved = mixin({ schema_version: 2 });
    const v2 = mixin({ schema_version: 2, source: "mixins/github-v2" });
    const fresh = [
      v2,
      // A v3 mixin cannot combine with a v2 agent, so it must not be picked.
      mixin({ schema_version: 3, source: "mixins/github-v3" }),
    ];
    expect(newestMixinVersion(saved, fresh, agent({ schema_version: 2, kind: "agent" }))).toEqual(
      v2,
    );
  });

  it("prefers the saved mixin's own provider when versions tie", () => {
    const saved = mixin({ provider_id: "provider" });
    const fresh = [
      mixin({ provider_id: "other", source: "other/mixins/github" }),
      mixin({ provider_id: "provider", source: "mixins/github-fresh" }),
    ];
    expect(newestMixinVersion(saved, fresh, agent())).toEqual(fresh[1]);
  });

  it("falls back to a deterministic source order when provider and version tie", () => {
    const saved = mixin();
    const fresh = [mixin({ source: "mixins/z-github" }), mixin({ source: "mixins/a-github" })];
    expect(newestMixinVersion(saved, fresh, agent())).toEqual(fresh[1]);
  });

  it("respects a mixin's required agent", () => {
    const saved = mixin();
    const fresh = [mixin({ required_agent: "codex", source: "mixins/github-fresh" })];
    expect(newestMixinVersion(saved, fresh, agent())).toBeNull();
  });

  it("returns null when the catalog no longer offers the mixin", () => {
    const saved = mixin();
    expect(newestMixinVersion(saved, [mixin({ name: "other" })], agent())).toBeNull();
    expect(newestMixinVersion(saved, [], agent())).toBeNull();
  });

  it("ignores kits without usable metadata", () => {
    const saved = mixin();
    const fresh = [mixin({ id: "", source: "mixins/github-fresh" })];
    expect(newestMixinVersion(saved, fresh, agent())).toBeNull();
    expect(newestMixinVersion(mixin({ id: "" }), fresh, agent())).toBeNull();
  });

  it("never picks a non-mixin kit sharing the mixin's name", () => {
    const saved = mixin();
    const fresh = [agent({ name: "github", source: "mixins/github-fresh" })];
    expect(newestMixinVersion(saved, fresh, agent())).toBeNull();
  });
});

describe("upgradeSavedMixins", () => {
  const portArgument = {
    name: "PORT",
    description: "Port",
    required: true,
    default: "3000",
    choices: [],
  };
  const savedMixin = mixin({
    id: "provider:mixins/github@old",
    source: "mixins/github@old",
    arguments: [portArgument],
  });
  const freshMixin = mixin({
    id: "provider:mixins/github@new",
    source: "mixins/github@new",
    arguments: [portArgument],
  });
  const values = {
    "provider:mixins/github@old": { PORT: "8080", REMOVED: "gone" },
  };

  it("moves the selection to the fresh version and carries valid argument values", () => {
    const result = upgradeSavedMixins(agent(), [savedMixin], [freshMixin], values);
    expect(result.mixins).toEqual([freshMixin]);
    expect(result.values).toEqual({
      "provider:mixins/github@new": { PORT: "8080" },
    });
    expect(result.upgraded).toEqual([{ id: freshMixin.id, name: "github" }]);
    expect(result.missing).toEqual([]);
  });

  it("keeps the stale saved kit in the catalog only for selections discovery cannot replace", () => {
    const staleAgent = agent({ id: "provider:agents/claude@old", source: "agents/claude@old" });
    const missing = mixin({
      id: "provider:mixins/legacy@old",
      source: "mixins/legacy@old",
      name: "legacy",
    });
    const result = upgradeSavedMixins(staleAgent, [savedMixin, missing], [freshMixin], {});
    // The upgraded mixin's old entry must not linger next to its replacement.
    expect(result.retained).toEqual([staleAgent, missing]);
  });

  it("leaves mixins whose source is unchanged alone", () => {
    const staleAgent = agent({ id: "provider:agents/claude@old", source: "agents/claude@old" });
    const result = upgradeSavedMixins(staleAgent, [freshMixin], [freshMixin], values);
    expect(result.mixins).toEqual([freshMixin]);
    expect(result.upgraded).toEqual([]);
    expect(result.retained).toEqual([staleAgent]);
  });

  it("drops carried values the new version no longer accepts", () => {
    const strict = mixin({
      id: "provider:mixins/github@new",
      source: "mixins/github@new",
      arguments: [{ ...portArgument, choices: ["3000", "8080"] }],
    });
    const result = upgradeSavedMixins(agent(), [savedMixin], [strict], {
      "provider:mixins/github@old": { PORT: "9999" },
    });
    expect(result.values).toEqual({});
  });

  it("reports a mixin as missing when discovery offers nothing compatible", () => {
    const staleAgent = agent({ id: "provider:agents/claude@old", source: "agents/claude@old" });
    const incompatible = mixin({ required_agent: "codex", source: "mixins/github@new" });
    const result = upgradeSavedMixins(staleAgent, [savedMixin], [incompatible], values);
    expect(result.mixins).toEqual([savedMixin]);
    expect(result.missing).toEqual([{ id: savedMixin.id, name: "github" }]);
    expect(result.upgraded).toEqual([]);
    expect(result.retained).toEqual([staleAgent, savedMixin]);
  });

  it("lets only one same-name mixin claim a single replacement", () => {
    const other = mixin({
      id: "other:mixins/github@old",
      source: "mixins/github@old",
      provider_id: "other",
    });
    const result = upgradeSavedMixins(agent(), [savedMixin, other], [freshMixin], {});
    expect(result.mixins).toEqual([freshMixin, other]);
    expect(result.upgraded).toEqual([{ id: freshMixin.id, name: "github" }]);
    expect(result.missing).toEqual([{ id: other.id, name: "github" }]);
  });

  it("handles empty inputs without touching values", () => {
    const staleAgent = agent({ id: "provider:agents/claude@old", source: "agents/claude@old" });
    expect(upgradeSavedMixins(staleAgent, [], [], values)).toEqual({
      mixins: [],
      values,
      retained: [staleAgent],
      upgraded: [],
      missing: [],
    });
  });

  it("keeps value entries of unaffected kits intact", () => {
    const result = upgradeSavedMixins(agent(), [savedMixin], [freshMixin], {
      "provider:agents/claude": { PORT: "4000" },
      "provider:mixins/github@old": { PORT: "8080" },
    });
    expect(result.values["provider:agents/claude"]).toEqual({ PORT: "4000" });
  });
});
