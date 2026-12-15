import { invoke } from "./transport";

export type SecretScopeKindDto = "global" | "hostOnly" | "sandbox";

export interface SecretRecordDto {
  scope: string;
  scopeKind: SecretScopeKindDto;
  type: string;
  name: string;
  secret: string;
}

export interface CustomSecretDto {
  scope: string | null;
  environmentVariable: string | null;
  placeholder: string | null;
  targets: string[];
}

export interface SecretListDto {
  secrets: SecretRecordDto[];
  customSecrets: CustomSecretDto[];
  shadowedServices: string[];
  envOnlyCount: number;
}

export const listSecrets = () => invoke<SecretListDto>("list_secrets");

export const setSecret = (secretType: string, scope: string, name: string, value: string) =>
  invoke<string>("set_secret", { secretType, scope, name, value });

export const removeSecret = (secretType: string, scope: string, name: string) =>
  invoke<string>("remove_secret", { secretType, scope, name });
