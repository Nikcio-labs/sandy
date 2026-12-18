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
  /** RE2 expression the whole value must match. Older records omit it. */
  pattern?: string | null;
}

export interface KitCredentialDto {
  service: string;
  label?: string | null;
  description?: string;
  required?: boolean;
  env_var?: string | null;
  supports_oauth?: boolean;
}

export interface KitOptionDto {
  id: string;
  name: string;
  /** The provider's label for a mixin. Older records omit it. */
  display_name?: string | null;
  description: string;
  source: string;
  schema_version: number;
  kind: string;
  provider_id: string;
  required_agent: string | null;
  /** The tag or configured reference discovery resolved the pinned commit from. Older records omit it. */
  reference?: string | null;
  arguments: KitArgumentDto[];
  /** Credentials declared by this kit. Older records omit it. */
  credentials?: KitCredentialDto[];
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
export const pickKitFolder = () => invoke<string | null>("pick_kit_folder");
