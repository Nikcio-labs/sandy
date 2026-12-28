import type { TauriMock } from "../tauri-mock";

export function desktopHandlers(mock: TauriMock) {
  const files = new Map([
    [
      "/home/agent/logo.svg",
      '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><circle cx="80" cy="80" r="72" fill="#f69035"/></svg>',
    ],
    [
      "/home/agent/README.md",
      [
        "# Web",
        "",
        "Run `pnpm dev` to start the **local** server.",
        "",
        "- Hot reload enabled",
        "- [Documentation](https://example.com/docs)",
        "",
        "```sh",
        "pnpm dev",
        "```",
      ].join("\n"),
    ],
    ["/home/agent/src/app.ts", 'console.log("Hello Sandy");'],
  ]);
  const folders = new Set(["/", "/home", "/home/agent", "/home/agent/src"]);
  const join = (dir: string, entryName: string) =>
    `${dir === "/" ? "" : dir}/${entryName}`;
  const exists = (target: string) => files.has(target) || folders.has(target);
  const sortEntries = (entries: { name: string; directory: boolean }[]) =>
    entries.sort(
      (a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name),
    );

  mock.handle("desktop_directory", ({ path }) => {
    const current = String(path) || "/home/agent";
    if (!folders.has(current)) throw new Error("No such folder.");
    const prefix = current === "/" ? "/" : `${current}/`;
    const entries = [...folders, ...files.keys()]
      .filter(
        (item) =>
          item.startsWith(prefix) && item !== prefix && !item.slice(prefix.length).includes("/"),
      )
      .map((item) => ({ name: item.slice(prefix.length), directory: folders.has(item) }));
    return { path: current, entries: sortEntries(entries) };
  });
  mock.handle("desktop_preview", ({ path }) => {
    const key = String(path);
    const content = files.get(key);
    if (content === undefined) throw new Error("File not found.");
    return {
      image: key.endsWith(".svg") ? `data:image/svg+xml;base64,${btoa(content)}` : null,
      text: key.endsWith(".svg") ? null : content,
      truncated: false,
    };
  });
  mock.handle("desktop_save", ({ path, original, text }) => {
    if (files.get(String(path)) !== original) throw new Error("File changed outside the editor.");
    files.set(String(path), String(text));
  });
  mock.handle("desktop_create", ({ path, entryName, directory }) => {
    const parent = String(path);
    const name = String(entryName);
    if (!folders.has(parent)) throw new Error("No such folder.");
    const target = join(parent, name);
    if (exists(target)) throw new Error("An item with that name already exists.");
    if (directory) folders.add(target);
    else files.set(target, "");
    return target;
  });
  mock.handle("desktop_rename", ({ path, newName }) => {
    const source = String(path);
    const nextName = String(newName);
    const parent = source.slice(0, source.lastIndexOf("/")) || "/";
    const target = join(parent, nextName);
    if (!exists(source)) throw new Error("Item not found.");
    if (exists(target)) throw new Error("An item with that name already exists.");
    if (files.has(source)) {
      files.set(target, files.get(source)!);
      files.delete(source);
    } else {
      const prefix = `${source}/`;
      const movedFolders = [...folders].filter((item) => item === source || item.startsWith(prefix));
      for (const item of movedFolders) folders.delete(item);
      for (const item of movedFolders) {
        folders.add(item === source ? target : `${target}${item.slice(source.length)}`);
      }
      const movedFiles = [...files.entries()].filter(([item]) => item.startsWith(prefix));
      for (const [item] of movedFiles) files.delete(item);
      for (const [item, value] of movedFiles) {
        files.set(`${target}${item.slice(source.length)}`, value);
      }
    }
    return target;
  });
  mock.handle("desktop_delete", ({ path }) => {
    const target = String(path);
    if (target === "/" || !exists(target)) throw new Error("Item not found.");
    if (files.has(target)) {
      files.delete(target);
      return;
    }
    const prefix = `${target}/`;
    for (const item of folders) {
      if (item === target || item.startsWith(prefix)) folders.delete(item);
    }
    for (const item of files.keys()) {
      if (item.startsWith(prefix)) files.delete(item);
    }
  });
  mock.handle("open_vscode", () => {});
  mock.handle("desktop_upload", ({ path }) => {
    const file = `${path === "/" ? "" : String(path)}/upload.txt`;
    if (files.has(file)) throw new Error("File already exists.");
    files.set(file, "Uploaded from this computer.");
    return 1;
  });
  mock.handle("desktop_download", ({ path }) => files.has(String(path)));
  const mappings = new Set<string>();
  mock.handle("desktop_ports", ({ binding }) => {
    if (binding) {
      const { host, remote, publish } = binding as {
        host: number;
        remote: number;
        publish: boolean;
      };
      const row = `127.0.0.1:${host} → ${remote}/tcp`;
      if (publish) mappings.add(row);
      else mappings.delete(row);
    }
    return [...mappings].join("\n");
  });

  const sessions = new Map<string, { output: string; wake?: () => void }>();
  const encoder = new TextEncoder();
  mock.handle("desktop_session", ({ name, chat }) => {
    const id = crypto.randomUUID();
    sessions.set(id, { output: chat ? "Agent chat (testing mode)\r\n> " : `${String(name)}:~$ ` });
    return { id, agent: chat ? (name === "web" ? "claude" : "opencode") : null };
  });
  mock.handle("desktop_read", async ({ id }) => {
    const session = sessions.get(String(id));
    if (!session) return new ArrayBuffer(0);
    if (!session.output)
      await new Promise<void>((resolve) => {
        session.wake = resolve;
      });
    const bytes = encoder.encode(session.output);
    session.output = "";
    return bytes.buffer;
  });
  mock.handle("desktop_control", ({ id, action }) => {
    const session = sessions.get(String(id));
    if (!session) return;
    if (action === "close") sessions.delete(String(id));
    else if (typeof action === "object" && action && "input" in action) {
      session.output += String(action.input).replaceAll("\r", "\r\n");
    } else return;
    session.wake?.();
  });
}
