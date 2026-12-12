import type { KitArgument, KitArguments, KitOption } from "../../domain/catalog";
import type { SaveTemplateRequest } from "../../domain/templates";

export type { KitArgument, KitArguments, KitOption, SaveTemplateRequest };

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
  return `${lines.join("\n")}\n`;
}
