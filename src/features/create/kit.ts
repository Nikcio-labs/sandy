import type {
  Catalog,
  KitArgument,
  KitArguments,
  KitOption,
  Provider,
} from "../../domain/catalog";
import type { AdditionalWorkspace, SaveTemplateRequest } from "../../domain/templates";
import { invalid, valid, wholeValuePattern } from "../../common/lib/validation";
import type { FieldValidation } from "../../common/lib/validation";

export type { AdditionalWorkspace, KitArgument, KitArguments, KitOption, SaveTemplateRequest };

export interface AdditionalWorkspaceDraft extends AdditionalWorkspace {
  id: string;
}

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
export function mixinIdentity(kit: KitOption): string {
  const location = kit.source.replace(/#ref=[^&]*/, "#ref=");
  return `${kit.providerId}:${kit.kind}:${kit.name}:${location}`;
}

export function sameMixin(left: KitOption, right: KitOption): boolean {
  return (
    left.kind === "mixin" &&
    right.kind === "mixin" &&
    mixinIdentity(left) === mixinIdentity(right)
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

/**
 * The label a kit is shown under. Providers may declare a display name for
 * their mixins; the kit name stays authoritative for identity, duplicate
 * checks, and generated template files. `fallback` is the same mixin from
 * discovery, for template records saved before labels existed.
 */
export function kitLabel(kit: KitOption, fallback?: KitOption | null): string {
  return kit.displayName ?? fallback?.displayName ?? kit.name;
}

export function argumentValue(values: KitArguments, kit: KitOption, argument: KitArgument): string {
  return values[kit.id]?.[argument.name] ?? argument.default ?? "";
}

export type KitArgumentIssue = "missing" | "invalid";

/**
 * Why a kit argument's resolved value is unusable, or null when it is usable.
 * Patterns match the whole value; a pattern the browser cannot compile is
 * ignored so a malformed provider descriptor cannot lock the form.
 */
export function argumentIssue(
  argument: KitArgument,
  value: string,
): KitArgumentIssue | null {
  if (argument.required && !value.trim()) return "missing";
  if (argument.pattern) {
    const pattern = wholeValuePattern(argument.pattern);
    if (pattern && !pattern.test(value)) return "invalid";
  }
  return null;
}

/** Live feedback for a kit argument input, matching the kit's validity rules. */
export function argumentValidation(argument: KitArgument, value: string): FieldValidation {
  const issue = argumentIssue(argument, value);
  if (!issue) return valid();
  return invalid(
    issue === "missing"
      ? "Enter a value for this required setting."
      : "Use a value that matches this setting’s pattern.",
  );
}

export function kitArgumentsValid(kit: KitOption, values: KitArguments): boolean {
  return kit.arguments.every((argument) => {
    const value = argumentValue(values, kit, argument);
    return !argumentIssue(argument, value) && choicesAllow(argument, value);
  });
}

function choicesAllow(argument: KitArgument, value: string): boolean {
  return (
    !argument.choices.length ||
    (!value && !argument.required && argument.default === null) ||
    argument.choices.includes(value)
  );
}

/** The first reason a kit's inputs block saving, preferring missing values. */
export function kitInputIssue(kit: KitOption, values: KitArguments): KitArgumentIssue | null {
  let invalidInput = false;
  for (const argument of kit.arguments) {
    const value = argumentValue(values, kit, argument);
    if (argument.required && !value.trim()) return "missing";
    if (argumentIssue(argument, value) || !choicesAllow(argument, value)) invalidInput = true;
  }
  return invalidInput ? "invalid" : null;
}

export function argumentsAreValid(kits: KitOption[], values: KitArguments): boolean {
  return kits.every((kit) => kitArgumentsValid(kit, values));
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
    if (request.workspaceClone) {
      lines.push("workspace:", `  path: ${quote(escape(request.workspace))}`, "  clone: true");
    } else {
      lines.push(`workspace: ${quote(escape(request.workspace))}`);
    }
  }
  const additional = (request.additionalWorkspaces ?? []).filter((mount) => mount.path.trim());
  if (additional.length) {
    lines.push("additionalWorkspaces:");
    for (const mount of additional) {
      lines.push(`  - path: ${quote(escape(mount.path.trim()))}`);
      if (mount.target.trim()) {
        lines.push(`    target: ${quote(escape(mount.target.trim()))}`);
      }
      if (mount.readOnly) {
        lines.push("    readOnly: true");
      }
    }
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

/**
 * Live validation for template names. These rules mirror the backend's
 * environment-name check (`src-tauri/src/environments/validation.rs`): a name
 * written here is saved as `name:` in `sbxenv.yaml` and used as the default
 * sandbox name, so the two validators must accept the same values.
 */
export function validateTemplateName(value: string): string | null {
  if (!value) return "Enter a template name.";
  if (/\s/.test(value)) return "Spaces aren’t allowed. Use hyphens or dots instead.";
  if (!/^[a-zA-Z0-9]/.test(value)) return "Start with a letter or number.";
  if (!/^[a-zA-Z0-9_.-]+$/.test(value)) {
    return "Use only letters, numbers, dots, underscores, or hyphens.";
  }
  if (value.length > 128) return "Use 128 characters or fewer.";
  return null;
}

/** Checks for a POSIX (`/…`), Windows drive (`C:\…`), or UNC (`\\…`) absolute path. */
export function isAbsoluteHostPath(value: string): boolean {
  const trimmed = value.trim();
  return /^(\/|\\\\|[a-zA-Z]:[\\/])/.test(trimmed);
}

export function validateWorkspaceHostPath(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Choose a folder path.";
  if (!isAbsoluteHostPath(trimmed)) return "Enter an absolute folder path.";
  return null;
}

export function validateAdditionalWorkspaceTarget(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith("/") || trimmed.includes(":")) {
    return "Use an absolute container path starting with / and without ':'.";
  }
  return null;
}
