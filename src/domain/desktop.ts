import * as ipc from "./ipc/desktop";

export const { create, download, ports, remove, rename, save, upload } = ipc;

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

export async function connect(name: string, chat: boolean, cols: number, rows: number) {
  const { id, agent } = await ipc.session(name, chat, cols, rows);
  // Serialize keystrokes, pastes and resizes even when native workers start out of order.
  let pending = Promise.resolve();
  function send(action: Parameters<typeof ipc.control>[1]) {
    pending = pending.then(() => ipc.control(id, action));
    return pending;
  }
  return {
    agent,
    read: async () => new Uint8Array(await ipc.read(id)),
    write: (input: string) => send({ input }),
    resize: (width: number, height: number) => send({ resize: { cols: width, rows: height } }),
    close: () => ipc.control(id, "close"),
  };
}
