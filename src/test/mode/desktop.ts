import type { TauriMock } from "../tauri-mock";

export function desktopHandlers(mock: TauriMock) {
  const files = new Map([
    [
      "/home/agent/logo.svg",
      '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><circle cx="80" cy="80" r="72" fill="#f69035"/></svg>',
    ],
    ["/home/agent/README.md", "# Web\nRun pnpm dev to start the server."],
    ["/home/agent/src/app.ts", 'console.log("Hello Sandy");'],
  ]);
  const folders = ["/", "/home", "/home/agent", "/home/agent/src"];
  mock.handle("desktop_directory", ({ path }) => {
    const current = String(path) || "/home/agent";
    if (!folders.includes(current)) throw new Error("No such folder.");
    const prefix = current === "/" ? "/" : `${current}/`;
    const entries = [...folders, ...files.keys()]
      .filter(
        (item) =>
          item.startsWith(prefix) && item !== prefix && !item.slice(prefix.length).includes("/"),
      )
      .map((item) => ({ name: item.slice(prefix.length), directory: folders.includes(item) }));
    return { path: current, entries };
  });
  mock.handle("desktop_preview", ({ path }) => ({
    image: String(path).endsWith(".svg")
      ? `data:image/svg+xml;base64,${btoa(files.get(String(path))!)}`
      : null,
    text: String(path).endsWith(".svg") ? null : files.get(String(path)),
    truncated: false,
  }));
  mock.handle("desktop_save", ({ path, original, text }) => {
    if (files.get(String(path)) !== original) throw new Error("File changed outside the editor.");
    files.set(String(path), String(text));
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
