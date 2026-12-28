import * as ipc from "./ipc/desktop";

export const { closeHtmlPreview, create, download, remove, rename, save, upload } = ipc;

export interface PublishedPort {
  id: string;
  hostIp: string | null;
  hostPort: number | null;
  sandboxPort: number;
  protocol: string;
  active: boolean;
  state: string | null;
  address: string | null;
}

export interface PortBinding {
  hostIp?: string;
  host?: number;
  remote: number;
  protocol?: string;
  publish: boolean;
}

export interface ImageMetadata {
  format: string;
  width: number | null;
  height: number | null;
  color: string | null;
  exif: { label: string; value: string }[];
}

export interface FileProperties {
  name: string;
  path: string;
  isFolder: boolean;
  kind: string;
  size: number;
  permissions: string;
  mode: string;
  owner: string;
  group: string;
  modified: number | null;
  created: number | null;
  itemCount: number | null;
  image: ImageMetadata | null;
}

export function formatHostAddress(hostIp: string | null, hostPort: number | null): string | null {
  if (hostPort === null) return null;
  const host = hostIp || "127.0.0.1";
  return `${host.includes(":") && !host.startsWith("[") ? `[${host}]` : host}:${hostPort}`;
}

export async function ports(name: string, binding?: PortBinding): Promise<PublishedPort[]> {
  const rows = await ipc.ports(
    name,
    binding
      ? {
          host_ip: binding.hostIp,
          host: binding.host,
          remote: binding.remote,
          protocol: binding.protocol,
          publish: binding.publish,
        }
      : undefined,
  );
  return rows.map((row) => ({
    id: `${row.host_ip ?? ""}:${row.host_port ?? ""}:${row.sandbox_port}/${row.protocol}`,
    hostIp: row.host_ip,
    hostPort: row.host_port,
    sandboxPort: row.sandbox_port,
    protocol: row.protocol,
    active: row.active,
    state: row.state,
    address: formatHostAddress(row.host_ip, row.host_port),
  }));
}

export async function properties(name: string, path: string): Promise<FileProperties> {
  const dto = await ipc.properties(name, path);
  return {
    name: dto.name,
    path: dto.path,
    isFolder: dto.directory,
    kind: dto.kind,
    size: dto.size,
    permissions: dto.permissions,
    mode: dto.mode,
    owner: dto.owner,
    group: dto.group,
    modified: dto.modified,
    created: dto.created,
    itemCount: dto.item_count,
    image: dto.image,
  };
}

export async function folder(name: string, path: string) {
  const result = await ipc.directory(name, path);
  return {
    path: result.path,
    entries: result.entries.map((entry) => ({
      name: entry.name,
      path: `${result.path === "/" ? "" : result.path}/${entry.name}`,
      isFolder: entry.directory,
    })),
  };
}

export async function preview(name: string, path: string) {
  const { text, image, truncated } = await ipc.preview(name, path);
  return { text, image, truncated };
}

export async function htmlPreview(
  name: string,
  path: string,
  html: string,
  id?: string,
): Promise<{ id: string; url: string } | null> {
  const handle = await ipc.htmlPreview(name, path, html, id);
  return handle ? { id: handle.id, url: handle.url } : null;
}

export async function connect(name: string, chat: boolean, cols: number, rows: number) {
  const { id, agent } = await ipc.session(name, chat, cols, rows);
  // Serialize keystrokes, pastes, resizes and close even when native workers start out of order.
  let pending: Promise<void> = Promise.resolve();
  function send(action: Parameters<typeof ipc.control>[1]) {
    const run = pending.then(() => ipc.control(id, action));
    pending = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
  return {
    agent,
    read: async () => new Uint8Array(await ipc.read(id)),
    write: (input: string) => send({ input }),
    resize: (width: number, height: number) => send({ resize: { cols: width, rows: height } }),
    close: () => send("close"),
  };
}
