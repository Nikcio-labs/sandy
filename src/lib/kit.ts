import type { KitArgument, KitArguments, KitOption } from "./catalog";
import type { SaveTemplateRequest } from "./templates";

export type { KitArgument, KitArguments, KitOption, SaveTemplateRequest };

/** Unknown or incomplete metadata must never turn into a selectable kit. */
export function hasKitMetadata(kit: KitOption): boolean {
  return !!(
    kit &&
    typeof kit.id === "string" &&
    kit.id.trim() &&
    typeof kit.name === "string" &&
    kit.name.trim() &&
    typeof kit.source === "string" &&
    kit.source.trim() &&
    typeof kit.description === "string" &&
    typeof kit.provider_id === "string" &&
    kit.provider_id.trim() &&
    (kit.schema_version === 2 || kit.schema_version === 3) &&
    (kit.kind === "mixin" ||
      (kit.schema_version === 2 && kit.kind === "agent") ||
      (kit.schema_version === 3 && kit.kind === "workload")) &&
    (kit.required_agent === null || typeof kit.required_agent === "string") &&
    Array.isArray(kit.arguments) &&
    kit.arguments.every(
      (argument) =>
        argument &&
        typeof argument.name === "string" &&
        argument.name.trim() &&
        typeof argument.description === "string" &&
        typeof argument.required === "boolean" &&
        (argument.default === null || typeof argument.default === "string") &&
        Array.isArray(argument.choices) &&
        argument.choices.every((choice) => typeof choice === "string"),
    )
  );
}

export function isCompatibleMixin(mixin: KitOption, agent: KitOption): boolean {
  return (
    hasKitMetadata(agent) &&
    hasKitMetadata(mixin) &&
    agent.kind !== "mixin" &&
    mixin.kind === "mixin" &&
    mixin.schema_version === agent.schema_version &&
    (mixin.required_agent === null || mixin.required_agent === agent.name)
  );
}

/**
 * The newest catalog entry that can replace a saved mixin after a discovery
 * refresh: the same mixin by name, among versions the agent still combines
 * with (a newer schema the agent cannot use must not silently break the
 * template), preferring the highest kit version, then the mixin's own
 * provider, then a deterministic source order. Null when discovery offers no
 * usable replacement and the saved selection needs manual attention.
 */
export function newestMixinVersion(
  mixin: KitOption,
  kits: KitOption[],
  agent: KitOption,
): KitOption | null {
  if (!hasKitMetadata(mixin) || !hasKitMetadata(agent)) return null;
  const replacements = kits
    .filter((kit) => kit.kind === "mixin" && kit.name === mixin.name)
    .filter((kit) => isCompatibleMixin(kit, agent))
    .sort(
      (left, right) =>
        right.schema_version - left.schema_version ||
        Number(right.provider_id === mixin.provider_id) -
          Number(left.provider_id === mixin.provider_id) ||
        left.source.localeCompare(right.source),
    );
  return replacements[0] ?? null;
}

/** One mixin selection the upgrade touched, identified for the wizard's UI. */
export interface MixinUpdate {
  id: string;
  name: string;
}

/** What opening a template changed about its saved mixin selections. */
export interface MixinUpdates {
  upgraded: MixinUpdate[];
  missing: MixinUpdate[];
}

/** The edit wizard's selections after moving saved mixins to new versions. */
export interface SavedMixinUpgrade {
  /** Mixin selections after the upgrade, in saved order. */
  mixins: KitOption[];
  /** Argument values remapped onto the upgraded kit ids. */
  values: KitArguments;
  /**
   * Saved kits (the agent and mixins without a fresh replacement) that a
   * refreshed discovery did not return and the catalog still needs, or the
   * selections would render from metadata no catalog entry backs.
   */
  retained: KitOption[];
  /** Mixins moved to a newer discovered version. */
  upgraded: MixinUpdate[];
  /** Mixins discovery no longer offers; they need manual attention. */
  missing: MixinUpdate[];
}

/**
 * Moves saved mixin selections onto the newest discovered version of the
 * same mixin. A discovery refresh re-issues every kit with a new source (the
 * resolved Git commit is embedded in it), so saved selections never match by
 * source and would otherwise stay pinned to stale metadata. Entered argument
 * values follow the mixin onto the new id, dropping values the new version
 * no longer declares or accepts so the wizard never starts from a selection
 * that cannot pass validation.
 */
export function upgradeSavedMixins(
  agent: KitOption,
  mixins: KitOption[],
  freshKits: KitOption[],
  values: KitArguments,
): SavedMixinUpgrade {
  const upgraded: MixinUpdate[] = [];
  const missing: MixinUpdate[] = [];
  const replaced = new Set<string>();
  // Two saved mixins can share a name (different providers); when discovery
  // offers a single replacement, only one selection can claim it.
  const claimed = new Set<string>();
  const nextValues: KitArguments = { ...values };
  const upgradedMixins = mixins.map((mixin) => {
    if (freshKits.some((fresh) => fresh.source === mixin.source)) return mixin;
    const fresh = newestMixinVersion(mixin, freshKits, agent);
    if (!fresh || claimed.has(fresh.id)) {
      missing.push({ id: mixin.id, name: mixin.name });
      return mixin;
    }
    claimed.add(fresh.id);
    upgraded.push({ id: fresh.id, name: mixin.name });
    replaced.add(mixin.id);
    const entered = values[mixin.id];
    if (entered) {
      const kept = Object.fromEntries(
        Object.entries(entered).filter(([argument, value]) => {
          const declared = fresh.arguments.find((a) => a.name === argument);
          return (
            declared !== undefined && (!declared.choices.length || declared.choices.includes(value))
          );
        }),
      );
      if (Object.keys(kept).length) nextValues[fresh.id] = kept;
    }
    return fresh;
  });
  for (const id of replaced) delete nextValues[id];
  return {
    mixins: upgradedMixins,
    values: nextValues,
    retained: [agent, ...mixins].filter(
      (kit) => !replaced.has(kit.id) && !freshKits.some((fresh) => fresh.source === kit.source),
    ),
    upgraded,
    missing,
  };
}

export function argumentValue(values: KitArguments, kit: KitOption, argument: KitArgument): string {
  return values[kit.id]?.[argument.name] ?? argument.default ?? "";
}

export function argumentsAreValid(kits: KitOption[], values: KitArguments): boolean {
  return kits.every((kit) =>
    kit.arguments.every((argument) => {
      const value = argumentValue(values, kit, argument);
      if (argument.required && !value.trim()) return false;
      return (
        !argument.choices.length ||
        (!value && !argument.required && argument.default === null) ||
        argument.choices.includes(value)
      );
    }),
  );
}

export function resolvedArguments(kits: KitOption[], values: KitArguments): KitArguments {
  return Object.fromEntries(
    kits.map((kit) => [
      kit.id,
      Object.fromEntries(
        kit.arguments
          .filter(
            (argument) =>
              argumentValue(values, kit, argument) !== "" ||
              argument.default !== null ||
              argument.required,
          )
          .map((argument) => [argument.name, argumentValue(values, kit, argument)]),
      ),
    ]),
  );
}

/** Mirrors sbxenv's documented format; saved previews always use backend content. */
export function previewTemplate(request: SaveTemplateRequest): string {
  const quote = (value: string) => JSON.stringify(value);
  const escape = (value: string) => value.replace(/\$\{\{/g, () => "$${{");
  const { agent } = request;
  // Built-in shortcuts are selected by the agent name alone; sbx resolves
  // them to published v3 kits, so a v2 agent record is always a custom kit.
  const builtin =
    agent.provider_id === "builtin" &&
    agent.source === agent.name &&
    agent.schema_version === 3 &&
    agent.kind === "workload";
  const kits = [...(builtin ? [] : [agent]), ...request.mixins];
  const lines = [
    'schemaVersion: "1"',
    `name: ${quote(request.name)}`,
    `agent: ${quote(agent.name)}`,
  ];
  // An empty workspace omits the field: the sandbox is mountless and isolated
  // from the host file system.
  if (request.workspace) {
    lines.push(`workspace: ${quote(escape(request.workspace))}`);
  }
  if (kits.length) {
    lines.push("kits:");
    for (const kit of kits) {
      const args = Object.entries(request.arguments[kit.id] ?? {}).sort(([left], [right]) =>
        left.localeCompare(right),
      );
      if (!args.length) {
        lines.push(`  - ${quote(kit.source)}`);
      } else {
        lines.push(`  - source: ${quote(kit.source)}`, "    args:");
        for (const [name, value] of args) {
          lines.push(`      ${quote(name)}: ${quote(escape(value))}`);
        }
      }
    }
  }
  return `${lines.join("\n")}\n`;
}
