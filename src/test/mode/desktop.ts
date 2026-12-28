import type { TauriMock } from "../tauri-mock";

interface MockPort {
  host_ip: string | null;
  host_port: number | null;
  sandbox_port: number;
  protocol: string;
  active: boolean;
  state: string | null;
}

const SAMPLE_JPEG_DATA =
  "data:image/svg+xml;base64," +
  btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="240" height="160" fill="#ffefd5"/><circle cx="120" cy="80" r="46" fill="#b7460c"/></svg>',
  );

export function desktopHandlers(mock: TauriMock) {
  const files = new Map([
    [
      "/home/agent/logo.svg",
      '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><circle cx="80" cy="80" r="72" fill="#f69035"/></svg>',
    ],
    ["/home/agent/photo.jpg", SAMPLE_JPEG_DATA],
    [
      "/home/agent/README.md",
      [
        "# Web",
        "",
        "Run `pnpm dev` to start the **local** server. Jump to [Usage](#usage) or open [app.ts](./src/app.ts).",
        "",
        "![Logo](./logo.svg)",
        "",
        "- [x] Hot reload enabled",
        "- [ ] Deploy preview",
        "",
        "| Option | Default | Notes |",
        "| :--- | :---: | ---: |",
        "| Host | `127.0.0.1` | Loopback |",
        "| Port | `5173` | Dev server |",
        "",
        "```ts",
        'const greeting = "hello";',
        "```",
        "",
        "```diff",
        "- const oldPort = 3000;",
        "+ const newPort = 5173;",
        "```",
        "",
        "```mermaid",
        "graph LR",
        "  A[Browser] --> B[Sandbox]",
        "```",
        "",
        "## Usage",
        "",
        "Visit [Documentation](https://example.com/docs) for details[^note].",
        "",
        "<details>",
        "<summary>Advanced notes</summary>",
        "Inner **collapsible** content with `code`.",
        "</details>",
        "",
        "[^note]: Footnote details with a [link](https://example.com).",
      ].join("\n"),
    ],
    ["/home/agent/src/app.ts", 'console.log("Hello Sandy");'],
    [
      "/home/agent/index.html",
      [
        "<!doctype html>",
        '<html lang="en">',
        "<head>",
        '<meta charset="utf-8">',
        "<title>Web preview</title>",
        "<style>",
        "  .card { border: 1px solid #d9d1c2; border-radius: 12px; padding: 16px; background: #fffbf5; }",
        "  .lead { color: #5b5346; margin-top: 6px; }",
        "</style>",
        "</head>",
        "<body>",
        '  <div class="card">',
        '    <img src="./logo.svg" alt="Sandy logo" width="48" height="48">',
        '    <h1 style="margin: 10px 0 0; color: #b7460c;">Isolated HTML preview</h1>',
        '    <p class="lead">Rendered inside a sandboxed frame with no scripts or external access.</p>',
        "    <details><summary>Details</summary><p>Styles and local images work safely.</p></details>",
        "  </div>",
        "</body>",
        "</html>",
      ].join("\n"),
    ],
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
    if (key.endsWith(".svg")) {
      return {
        image: `data:image/svg+xml;base64,${btoa(content)}`,
        text: null,
        truncated: false,
      };
    }
    if (key.endsWith(".jpg")) {
      return {
        image: content,
        text: null,
        truncated: false,
      };
    }
    return {
      image: null,
      text: content,
      truncated: false,
    };
  });
  mock.handle("desktop_properties", ({ path }) => {
    const key = String(path);
    if (!exists(key)) throw new Error("Item not found.");
    const name = key === "/" ? "/" : key.slice(key.lastIndexOf("/") + 1);
    if (folders.has(key)) {
      const prefix = key === "/" ? "/" : `${key}/`;
      const children = [...folders, ...files.keys()].filter(
        (item) =>
          item.startsWith(prefix) && item !== prefix && !item.slice(prefix.length).includes("/"),
      );
      return {
        name,
        path: key,
        directory: true,
        kind: "directory",
        size: 4096,
        permissions: "drwxr-xr-x",
        mode: "755",
        owner: "agent",
        group: "agent",
        modified: 1_735_300_000,
        created: 1_735_200_000,
        item_count: children.length,
        image: null,
      };
    }
    const content = files.get(key) ?? "";
    const isPhoto = key.endsWith(".jpg");
    const isSvg = key.endsWith(".svg");
    return {
      name,
      path: key,
      directory: false,
      kind: "regular file",
      size: content.length,
      permissions: "-rw-r--r--",
      mode: "644",
      owner: "agent",
      group: "agent",
      modified: 1_735_300_000,
      created: null,
      item_count: null,
      image: isPhoto
        ? {
            format: "JPEG",
            width: 4032,
            height: 3024,
            color: "YCbCr (8-bit)",
            exif: [
              { label: "Camera", value: "Fujifilm X100V" },
              { label: "Lens", value: "23mm F2" },
              { label: "Exposure", value: "1/250 s" },
              { label: "Aperture", value: "f/2.8" },
              { label: "ISO", value: "400" },
              { label: "Orientation", value: "Normal" },
              { label: "GPS", value: "55.6761° N, 12.5683° E" },
            ],
          }
        : isSvg
          ? {
              format: "SVG",
              width: 160,
              height: 160,
              color: "Vector",
              exif: [],
            }
          : null,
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
  mock.handle("desktop_html_preview", () => null);
  mock.handle("desktop_html_preview_close", () => {});
  const mappings = new Map<string, MockPort>();
  mock.handle("desktop_ports", ({ binding }) => {
    if (binding) {
      const { host_ip, host, remote, protocol, publish } = binding as {
        host_ip?: string;
        host?: number;
        remote: number;
        protocol?: string;
        publish: boolean;
      };
      const ip = host_ip ?? (publish ? "127.0.0.1" : "");
      const hostPort = host ?? (publish ? remote : null);
      const proto = protocol ?? "tcp4";
      const key = `${ip}:${hostPort ?? ""}:${remote}/${proto}`;
      if (publish) {
        mappings.set(key, {
          host_ip: ip || "127.0.0.1",
          host_port: hostPort,
          sandbox_port: remote,
          protocol: proto,
          active: true,
          state: "active",
        });
      } else {
        mappings.delete(key);
      }
    }
    return [...mappings.values()];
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
