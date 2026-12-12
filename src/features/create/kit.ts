import type {
  Catalog,
  KitArgument,
  KitArguments,
  KitOption,
  Provider,
} from "../../domain/catalog";
import type { SaveTemplateRequest } from "../../domain/templates";

export type { KitArgument, KitArguments, KitOption, SaveTemplateRequest };

/**
 * Overlay a provider's freshly fetched kits on a cached discovery result.
 * Per-provider refresh only replaces that provider's kits and warnings, so
 * cached results for the other selected providers stay usable.
 */
export function applyProviderRefreshes(
  catalog: Catalog,
  refreshed: { provider: Provider; catalog: Catalog }[],
): Catalog {
  if (!refreshed.length) return catalog;
  const providerIds = new Set(refreshed.map((entry) => entry.provider.id));
  const warnings = catalog.warnings.filter(
    (warning) =>
      !refreshed.some(
        ({ provider }) =>
          warning.startsWith(`${provider.label}:`) || warning.startsWith(`${provider.label} /`),
      ),
  );
  const kits = catalog.kits.filter((kit) => !providerIds.has(kit.providerId));
  for (const entry of refreshed) {
    kits.push(...entry.catalog.kits);
    warnings.push(...entry.catalog.warnings);
  }
  kits.sort(
    (left, right) =>
      left.kind.localeCompare(right.kind) ||
      left.name.localeCompare(right.name) ||
      left.source.localeCompare(right.source),
  );
  const seen = new Set<string>();
  return {
    kits: kits.filter((kit) => {
      if (seen.has(kit.id)) return false;
      seen.add(kit.id);
      return true;
    }),
    warnings,
  };
}

// A provider can publish multiple directories with the same display name.
// Only the revision may change when replacing a selected mixin.
export function sameMixin(left: KitOption, right: KitOption): boolean {
  const location = (kit: KitOption) => kit.source.replace(/#ref=[^&]*/, "#ref=");
  return (
    left.kind === "mixin" &&
    right.kind === "mixin" &&
    left.providerId === right.providerId &&
    left.name === right.name &&
    location(left) === location(right)
  );
}

export function transferInputs(values: KitArguments, from: KitOption, to: KitOption): KitArguments {
  const entered = values[from.id] ?? {};
  const next = { ...values };
  delete next[from.id];
  next[to.id] = Object.fromEntries(
    to.arguments.flatMap(({ name, choices }) => {
      const value = entered[name];
      return typeof value === "string" && (!choices.length || choices.includes(value))
        ? [[name, value]]
        : [];
    }),
  );
  return next;
}

/** The built-in shell workload, offered as the most flexible starting point. */
const RECOMMENDED_AGENT = "shell";

export function isRecommendedAgent(kit: KitOption): boolean {
  return (
    kit.providerId === "builtin" &&
    kit.kind === "workload" &&
    kit.name === RECOMMENDED_AGENT &&
    kit.source === RECOMMENDED_AGENT
  );
}

/** Keep discovery order but lead with shell so the recommendation is found first. */
export function sortAgents(agents: KitOption[]): KitOption[] {
  return [...agents].sort(
    (left, right) => Number(isRecommendedAgent(right)) - Number(isRecommendedAgent(left)),
  );
}

export function isCompatibleMixin(mixin: KitOption, agent: KitOption): boolean {
  return (
    agent.kind !== "mixin" &&
    mixin.kind === "mixin" &&
    mixin.schemaVersion === agent.schemaVersion &&
    (mixin.requiredAgent === null || mixin.requiredAgent === agent.name)
  );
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
    agent.providerId === "builtin" &&
    agent.source === agent.name &&
    agent.schemaVersion === 3 &&
    agent.kind === "workload";
  const kits = [...(builtin ? [] : [agent]), ...request.mixins];
  const lines = [
    'schemaVersion: "1"',
    // Backend-validated to a safe charset, so it never needs the ${{ escape.
    `name: ${quote(request.name)}`,
    `agent: ${quote(escape(agent.name))}`,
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
        lines.push(`  - ${quote(escape(kit.source))}`);
      } else {
        lines.push(`  - source: ${quote(escape(kit.source))}`, "    args:");
        for (const [name, value] of args) {
          lines.push(`      ${quote(name)}: ${quote(escape(value))}`);
        }
      }
    }
  }
  // Host registrations are attached after creation, never redefined here:
  // the command only carries the registered names.
  if (request.mcpServers?.length) {
    const token =
      typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent)
        ? "%SBX_SANDBOX_NAME%"
        : "$SBX_SANDBOX_NAME";
    lines.push("lifecycle:", "  postCreate:");
    for (const server of request.mcpServers) {
      lines.push(
        '    - name: "Load MCP server tools"',
        `      command: ${quote(`sbx mcp load ${quote(server)} --sandbox ${quote(token)}`)}`,
        "      timeout: 3m",
      );
    }
  }
  return `${lines.join("\n")}\n`;
}
