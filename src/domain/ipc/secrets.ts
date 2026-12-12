import { invoke } from "./transport";

export interface ServiceSecretRecordDto {
  scope: string;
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
  secrets: ServiceSecretRecordDto[];
  customSecrets: CustomSecretDto[];
  shadowedServices: string[];
  envOnlyCount: number;
}

export const listSecrets = () => invoke<SecretListDto>("list_secrets");

export const setSecret = (scope: string, name: string, value: string) =>
  invoke<string>("set_secret", { scope, name, value });

export const removeSecret = (scope: string, name: string) =>
  invoke<string>("remove_secret", { scope, name });
