import type {
  Catalog,
  KitArgument,
  KitArguments,
  KitOption,
  Provider,
} from "../../domain/catalog";
import type { AdditionalWorkspace, SaveTemplateRequest } from "../../domain/templates";
import { absolutePathCheck, invalid, neutral, valid } from "../../common/lib/validation";
import type { FieldValidation } from "../../common/lib/validation";

export type { AdditionalWorkspace, KitArgument, KitArguments, KitOption, SaveTemplateRequest };

export interface AdditionalWorkspaceDraft extends AdditionalWorkspace {
  id: string;
}

/** Overlay a provider's freshly fetched kits on a cached discovery result. Per-provider refresh only replaces that provider's kits and warnings, so cached results for the other selected providers stay usable. */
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

// A provider can publish multiple directories with the same display name. Only the revision may change when replacing a selected mixin.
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

// Argument maps are plain objects keyed by provider-authored names. A name such as `constructor` resolves through Object.prototype unless the read is restricted to own properties, which is how a kit could otherwise turn an inherited function into a form value.
const readOwnArgument = (
  values: KitArguments,
  kitId: string,
  name: string,
): string | undefined => {
  if (!Object.prototype.hasOwnProperty.call(values, kitId)) return undefined;
  const entered: unknown = values[kitId];
  if (typeof entered !== "object" || entered === null) return undefined;
  if (!Object.prototype.hasOwnProperty.call(entered, name)) return undefined;
  const value = (entered as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
};

export function transferInputs(values: KitArguments, from: KitOption, to: KitOption): KitArguments {
  const next = { ...values };
  delete next[from.id];
  next[to.id] = Object.fromEntries(
    to.arguments.flatMap(({ name, choices }) => {
      const value = readOwnArgument(values, from.id, name);
      return value !== undefined && (!choices.length || choices.includes(value))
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

/** The label a kit is shown under. Providers may declare a display name for their mixins; the kit name stays authoritative for identity, duplicate checks, and generated template files. `fallback` is the same mixin from discovery, for template records saved before labels existed. */
export function kitLabel(kit: KitOption, fallback?: KitOption | null): string {
  return kit.displayName ?? fallback?.displayName ?? kit.name;
}

export function argumentValue(values: KitArguments, kit: KitOption, argument: KitArgument): string {
  return readOwnArgument(values, kit.id, argument.name) ?? argument.default ?? "";
}

type KitArgumentIssue = "missing" | "invalid" | null;

interface KitInputField {
  argument: KitArgument;
  value: string;
  issue: KitArgumentIssue;
  validation: FieldValidation;
}

export interface KitInputState {
  issue: KitArgumentIssue;
  fields: KitInputField[];
}

export type PatternResults = Map<KitArgument, { value: string; matches: boolean }>;

/** Only omitted values bypass validation. An explicit blank can override a default. */
function argumentOmitted(argument: KitArgument, value: string): boolean {
  return value === "" && argument.default === null && !argument.required;
}

export function validateKitInputs(kits: KitOption[], values: KitArguments, results: PatternResults) {
  const byKit = new Map<KitOption, KitInputState>();
  const pending: { argument: KitArgument; pattern: string; value: string }[] = [];
  const checked: PatternResults = new Map();

  for (const kit of kits) {
    const fields = kit.arguments.map((argument): KitInputField => {
      const value = argumentValue(values, kit, argument);
      const field = { argument, value };
      if (argument.required && !value.trim()) {
        return {
          ...field,
          issue: "missing",
          validation: invalid("Enter a value for this required setting."),
        };
      }
      if (argumentOmitted(argument, value)) {
        return { ...field, issue: null, validation: neutral() };
      }
      if (argument.choices.length && !argument.choices.includes(value)) {
        return {
          ...field,
          issue: "invalid",
          validation: invalid("Choose one of the available values."),
        };
      }
      if (argument.pattern !== null) {
        // A release switch can change the pattern without changing the name or value.
        const result = results.get(argument);
        if (result?.value !== value) {
          pending.push({ ...field, pattern: argument.pattern });
          return { ...field, issue: null, validation: neutral() };
        }
        checked.set(argument, result);
        if (!result.matches) {
          return {
            ...field,
            issue: "invalid",
            validation: invalid("Use a value that matches this setting’s pattern."),
          };
        }
      }
      return { ...field, issue: null, validation: value === "" ? neutral() : valid() };
    });
    const issue = fields.some((field) => field.issue === "missing")
      ? "missing"
      : fields.some((field) => field.issue)
        ? "invalid"
        : null;
    byKit.set(kit, { issue, fields });
  }
  const inputValid = !pending.length && kits.every((kit) => !byKit.get(kit)?.issue);
  return { byKit, pending, checked, inputValid };
}

export function resolvedArguments(kits: KitOption[], values: KitArguments): KitArguments {
  return Object.fromEntries(
    kits.map((kit) => [
      kit.id,
      Object.fromEntries(
        kit.arguments
          .filter((argument) => !argumentOmitted(argument, argumentValue(values, kit, argument)))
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
  // Built-in shortcuts are selected by the agent name alone; sbx resolves them to published v3 kits, so a v2 agent record is always a custom kit.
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
  // An empty workspace omits the field: the sandbox is mountless and isolated from the host file system.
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
  // Host registrations are attached after creation, never redefined here: the command only carries the registered names.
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

/** Live validation for template names. These rules mirror the backend's environment-name check (`src-tauri/src/environments/validation.rs`): a name written here is saved as `name:` in `sbxenv.yaml` and used as the default sandbox name, so the two validators must accept the same values. */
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

/** Optional custom save location: blank keeps Sandy's managed storage, otherwise the backend requires an absolute template file path. */
export function validateTemplateSavePath(value: string): string | null {
  return value.trim() ? absolutePathCheck(value, "template file") : null;
}

export function validateAdditionalWorkspaceTarget(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith("/") || trimmed.includes(":")) {
    return "Use an absolute container path starting with / and without ':'.";
  }
  return null;
}
