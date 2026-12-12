import { invoke } from "./transport";

export interface ProviderDto {
  id: string;
  label: string;
  kind: string;
  repository: string;
  reference: string;
  enabled: boolean;
}

export interface KitArgumentDto {
  name: string;
  description: string;
  required: boolean;
  default: string | null;
  choices: string[];
}

export interface KitOptionDto {
  id: string;
  name: string;
  description: string;
  source: string;
  schema_version: number;
  kind: string;
  provider_id: string;
  required_agent: string | null;
  /** The tag or configured reference discovery resolved the pinned commit from. Older records omit it. */
  reference?: string | null;
  arguments: KitArgumentDto[];
}

export interface CatalogDto {
  kits: KitOptionDto[];
  warnings: string[];
}

export type KitArgumentsDto = Record<string, Record<string, string>>;

export const getProviders = () => invoke<ProviderDto[]>("get_providers");
export const saveProviders = (providers: ProviderDto[]) =>
  invoke<ProviderDto[]>("save_providers", { providers });
export const providerVersions = (provider: ProviderDto, refresh?: boolean) =>
  invoke<string[]>("provider_versions", { provider, ...(refresh ? { refresh: true } : {}) });
export const discoverKits = (providers: ProviderDto[], refresh?: boolean) =>
  invoke<CatalogDto>("discover_kits", {
    providers,
    ...(refresh ? { refresh: true } : {}),
  });
export const pickWorkspace = () => invoke<string | null>("pick_workspace");
export const pickTemplatePath = () => invoke<string | null>("pick_template_path");
export const pickExistingTemplatePath = (current?: string) =>
  invoke<string | null>(
    "pick_existing_template_path",
    current === undefined ? undefined : { current },
  );
