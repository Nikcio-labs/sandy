import { shareInFlight } from "./inFlight";
import * as catalogIpc from "./ipc/catalog";
import type {
  CatalogDto,
  KitArgumentDto,
  KitArgumentsDto,
  KitOptionDto,
  ProviderDto,
} from "./ipc/catalog";

export interface Provider {
  id: string;
  label: string;
  kind: string;
  repository: string;
  reference: string;
  enabled: boolean;
}

export interface KitArgument {
  name: string;
  description: string;
  required: boolean;
  default: string | null;
  choices: string[];
  /**
   * The provider's RE2 expression for the whole value, or null when absent.
   * The setting editor only enforces patterns the browser can compile.
   */
  pattern: string | null;
}

export interface KitOption {
  id: string;
  name: string;
  /**
   * The provider's label for a mixin; null when it declares none. Identity and
   * generated YAML always use `name`.
   */
  displayName: string | null;
  description: string;
  source: string;
  schemaVersion: 2 | 3;
  kind: "agent" | "workload" | "mixin";
  providerId: string;
  requiredAgent: string | null;
  /** The GitHub tag or configured provider reference the pinned source came from; null or absent when unknown or built in. */
  reference?: string | null;
  arguments: KitArgument[];
}

export interface Catalog {
  kits: KitOption[];
  warnings: string[];
}

export type KitArguments = Record<string, Record<string, string>>;

export function toProvider(dto: ProviderDto): Provider {
  return {
    id: dto.id,
    label: dto.label,
    kind: dto.kind,
    repository: dto.repository,
    reference: dto.reference,
    enabled: dto.enabled,
  };
}

export function toProviderDto(provider: Provider): ProviderDto {
  return {
    id: provider.id,
    label: provider.label,
    kind: provider.kind,
    repository: provider.repository,
    reference: provider.reference,
    enabled: provider.enabled,
  };
}

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const toKitArgument = (value: KitArgumentDto): KitArgument | null => {
  if (typeof value !== "object" || value === null) return null;
  if (!isNonEmptyString(value.name)) return null;
  if (typeof value.description !== "string") return null;
  if (typeof value.required !== "boolean") return null;
  if (value.default !== null && typeof value.default !== "string") return null;
  if (
    !Array.isArray(value.choices) ||
    !value.choices.every((choice) => typeof choice === "string")
  ) {
    return null;
  }
  if (value.pattern !== undefined && value.pattern !== null && typeof value.pattern !== "string") {
    return null;
  }
  return {
    name: value.name,
    description: value.description,
    required: value.required,
    default: value.default,
    choices: [...value.choices],
    pattern: value.pattern ?? null,
  };
};

const toKitArgumentDto = (argument: KitArgument): KitArgumentDto => ({
  name: argument.name,
  description: argument.description,
  required: argument.required,
  default: argument.default,
  choices: [...argument.choices],
  pattern: argument.pattern,
});

/**
 * Reject metadata the create wizard cannot render instead of failing the
 * whole catalog. One malformed provider entry must not hide every other kit.
 */
export function toKitOption(dto: KitOptionDto): KitOption | null {
  if (typeof dto !== "object" || dto === null) return null;
  if (!isNonEmptyString(dto.id) || !isNonEmptyString(dto.name)) return null;
  if (!isNonEmptyString(dto.source) || !isNonEmptyString(dto.provider_id)) return null;
  if (typeof dto.description !== "string") return null;
  if (dto.schema_version !== 2 && dto.schema_version !== 3) return null;
  if (dto.kind !== "agent" && dto.kind !== "workload" && dto.kind !== "mixin") return null;
  const kindMatchesVersion =
    dto.kind === "mixin" ||
    (dto.schema_version === 2 && dto.kind === "agent") ||
    (dto.schema_version === 3 && dto.kind === "workload");
  if (!kindMatchesVersion) return null;
  if (dto.required_agent !== null && typeof dto.required_agent !== "string") return null;
  // Older template records predate reference; only a present non-null value
  // must be a string, so those records keep decoding with an unknown version.
  if (dto.reference !== undefined && dto.reference !== null && typeof dto.reference !== "string") {
    return null;
  }
  if (
    dto.display_name !== undefined &&
    dto.display_name !== null &&
    typeof dto.display_name !== "string"
  ) {
    return null;
  }
  if (!Array.isArray(dto.arguments)) return null;

  const arguments_: KitArgument[] = [];
  for (const argument of dto.arguments) {
    const mapped = toKitArgument(argument);
    if (!mapped) return null;
    arguments_.push(mapped);
  }

  return {
    id: dto.id,
    name: dto.name,
    // Blank labels would render an empty title, so they are treated as absent.
    displayName: isNonEmptyString(dto.display_name) ? dto.display_name : null,
    description: dto.description,
    source: dto.source,
    schemaVersion: dto.schema_version,
    kind: dto.kind,
    providerId: dto.provider_id,
    requiredAgent: dto.required_agent,
    reference: dto.reference ?? null,
    arguments: arguments_,
  };
}

export function toKitOptionDto(kit: KitOption): KitOptionDto {
  return {
    id: kit.id,
    name: kit.name,
    display_name: kit.displayName,
    description: kit.description,
    source: kit.source,
    schema_version: kit.schemaVersion,
    kind: kit.kind,
    provider_id: kit.providerId,
    required_agent: kit.requiredAgent,
    reference: kit.reference,
    arguments: kit.arguments.map(toKitArgumentDto),
  };
}

/** Arguments are keyed by kit id, then by argument name. */
export function toKitArguments(values: KitArgumentsDto): KitArguments {
  return Object.fromEntries(
    Object.entries(values).map(([kitId, kitValues]) => [kitId, { ...kitValues }]),
  );
}

export function toCatalog(dto: CatalogDto): Catalog {
  const seen = new Set<string>();
  const kits: KitOption[] = [];
  let excluded = 0;
  const options = Array.isArray(dto.kits) ? dto.kits : [];
  for (const option of options) {
    const kit = toKitOption(option);
    if (!kit || seen.has(kit.id)) {
      excluded += 1;
      continue;
    }
    seen.add(kit.id);
    kits.push(kit);
  }
  const warnings = Array.isArray(dto.warnings) ? dto.warnings : [];
  return {
    kits,
    warnings: [
      ...warnings,
      ...(excluded
        ? [
            `${excluded} entries with incomplete, unsupported, or duplicate kit metadata were excluded.`,
          ]
        : []),
    ],
  };
}

// Same dedupe as sandbox.ts's checkSetup: StrictMode double mounts must not
// read the provider store twice.
export const getProviders = shareInFlight(async () =>
  (await catalogIpc.getProviders()).map(toProvider),
);
export const saveProviders = async (providers: Provider[]) =>
  (await catalogIpc.saveProviders(providers.map(toProviderDto))).map(toProvider);
export const providerVersions = (provider: Provider, refresh?: boolean) =>
  catalogIpc.providerVersions(toProviderDto(provider), refresh);
export const discoverKits = async (providers: Provider[], refresh?: boolean) =>
  toCatalog(await catalogIpc.discoverKits(providers.map(toProviderDto), refresh));

export { pickWorkspace, pickTemplatePath, pickKitFolder } from "./ipc/catalog";
