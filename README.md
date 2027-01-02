# Sandy

<p align="center">
  <img src="src-tauri/icons/icon.png" alt="Sandy icon" width="120">
</p>

A desktop app for [Docker Sandboxes](https://docs.docker.com/ai/sandboxes/) with guided setup, reusable environment templates, and local sandbox management.

Docker Sandboxes are disposable development environments where AI coding agents run safely. Sandy handles Docker's `sbx` CLI behind the scenes so you do not have to learn terminal commands.

```mermaid
%% title: Getting started with Sandy
flowchart LR
  download["Download Sandy"] --> setup["Guided Setup"]
  setup --> create["Create or Pick Template"]
  create --> manage["Manage & Open Sandbox"]
```

## What it does

- **Sandboxes** — list, filter, start, stop, restart, and remove local sandboxes.
- **Open** — launch a running sandbox in Terminal, VS Code, or OpenCode Desktop.
- **Create** — assemble agents, tools, MCP servers, and folders with a guided wizard.
- **Templates** — save environments or link local `sbxenv.yaml` files to reuse later.
- **Setup** — install `sbx`, sign in to Docker, and prepare SSH access.

See the [feature guides](docs/README.md) for detailed behavior.

## Install

Download from the [Sandy website](https://sandy.nikcio.com/) or the [releases page](https://github.com/Nikcio-labs/sandy/releases):

| Platform | Installer |
| -------- | --------- |
| macOS (Apple silicon / Intel) | `.dmg` |
| Windows (x64 / ARM) | `.msi` or `.exe` |
| Linux (x64 / ARM) | `.AppImage` or `.deb` |

### macOS first launch

Sandy is not code-signed yet. If macOS says it cannot be opened or is damaged:

1. Drag **Sandy** from the `.dmg` into **Applications**.
2. Open **Terminal** (`Cmd + Space`, type `Terminal`, press Return).
3. Run `xattr -cr /Applications/Sandy.app` and open Sandy normally.

Repeat this only if macOS blocks Sandy again after an update.

## Build from source

Requires Node.js 26+, [pnpm](https://pnpm.io) (`corepack enable`), stable Rust, and [Tauri prerequisites](https://tauri.app/start/prerequisites/). On Ubuntu:

```bash
sudo apt install libwebkit2gtk-4.1-dev libssl-dev libgtk-3-dev \
  libayatana-appindicator3-dev librsvg2-dev libxdo-dev file pkg-config libdbus-1-dev
```

```bash
pnpm install
pnpm tauri dev    # development app
pnpm tauri build  # release installers
```

On Windows, install the **Desktop development with C++** workload if `link.exe` is missing (`winget install Microsoft.VisualStudio.BuildTools`).
