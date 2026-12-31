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

export interface PublishedPortDto {
  host_ip: string | null;
  host_port: number | null;
  sandbox_port: number;
  protocol: string;
  active: boolean;
  state: string | null;
}

export interface PortBindingDto {
  host_ip?: string;
  host?: number;
  remote: number;
  protocol?: string;
  publish: boolean;
}

export interface FilePropertiesDto {
  name: string;
  path: string;
  directory: boolean;
  kind: string;
  size: number;
  permissions: string;
  mode: string;
  owner: string;
  group: string;
  modified: number | null;
  created: number | null;
  item_count: number | null;
  image: {
    format: string;
    width: number | null;
    height: number | null;
    color: string | null;
    exif: { label: string; value: string }[];
  } | null;
}

export interface HtmlPreviewHandleDto {
  id: string;
  url: string;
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
export const properties = (name: string, path: string) =>
  invoke<FilePropertiesDto>("desktop_properties", { name, path });
export const download = (name: string, path: string) =>
  invoke<boolean>("desktop_download", { name, path });
export const upload = (name: string, path: string, dropId?: string) =>
  invoke<number>("desktop_upload", { name, path, dropId });
export const ports = (name: string, binding?: PortBindingDto) =>
  invoke<PublishedPortDto[]>("desktop_ports", { name, binding });
export const session = (name: string, chat: boolean, cols: number, rows: number) =>
  invoke<{ id: string; agent: string | null }>("desktop_session", { name, chat, cols, rows });
export const read = (id: string) => invoke<ArrayBuffer>("desktop_read", { id });
export const control = (
  id: string,
  action: "close" | { input: string } | { resize: { cols: number; rows: number } },
) => invoke<void>("desktop_control", { id, action });
export const htmlPreview = (name: string, path: string, html: string, id?: string) =>
  invoke<HtmlPreviewHandleDto | null>("desktop_html_preview", { name, path, html, id });
export const closeHtmlPreview = (id: string) =>
  invoke<void>("desktop_html_preview_close", { id });
