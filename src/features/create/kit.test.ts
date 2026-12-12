import { describe, expect, it } from "vite-plus/test";
import {
  argumentsAreValid,
  isCompatibleMixin,
  resolvedArguments,
  sameMixin,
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
