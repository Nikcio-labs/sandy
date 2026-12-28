import { invoke } from "./transport";

export interface DirectoryDto {
  path: string;
  entries: { name: string; directory: boolean }[];
}

export interface PreviewDto {
  text: string | null;
  image: string | null;
  truncated: boolean;
}

export const directory = (name: string, path: string) =>
  invoke<DirectoryDto>("desktop_directory", { name, path });
export const preview = (name: string, path: string) =>
  invoke<PreviewDto>("desktop_preview", { name, path });
export const save = (name: string, path: string, original: string, text: string) =>
  invoke<void>("desktop_save", { name, path, original, text });
export const create = (name: string, path: string, entryName: string, directory: boolean) =>
  invoke<string>("desktop_create", { name, path, entryName, directory });
export const rename = (name: string, path: string, newName: string) =>
  invoke<string>("desktop_rename", { name, path, newName });
export const remove = (name: string, path: string) =>
  invoke<void>("desktop_delete", { name, path });
export const download = (name: string, path: string) =>
  invoke<boolean>("desktop_download", { name, path });
export const upload = (name: string, path: string, dropId?: string) =>
  invoke<number>("desktop_upload", { name, path, dropId });
export const ports = (name: string, binding?: { host: number; remote: number; publish: boolean }) =>
  invoke<string>("desktop_ports", { name, binding });
export const session = (name: string, chat: boolean, cols: number, rows: number) =>
  invoke<{ id: string; agent: string | null }>("desktop_session", { name, chat, cols, rows });
export const read = (id: string) => invoke<ArrayBuffer>("desktop_read", { id });
export const control = (
  id: string,
  action: "close" | { input: string } | { resize: { cols: number; rows: number } },
) => invoke<void>("desktop_control", { id, action });
