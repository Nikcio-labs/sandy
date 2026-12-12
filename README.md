# Sandy

<p align="center">
  <img src="src-tauri/icons/icon.png" alt="Sandy icon" width="120">
</p>

A desktop app for [Docker Sandboxes](https://docs.docker.com/ai/sandboxes/) with guided setup, reusable environment templates, and local sandbox management.

Docker Sandboxes are disposable development environments that AI coding agents work inside. Sandy drives Docker's `sbx` command-line tool, which manages those sandboxes on your computer — you never need to learn the CLI; Sandy installs it and runs its commands for you.

## What it does

- **Sandboxes** - see your local sandboxes and manage them.
- **Open** - connect to a running sandbox.
- **Create** - create your own sandboxes with an intuitive picker interface.
- **Templates** - save predefined environments and relaunch them later with a different name or workspace.
- **Setup** - Guided setup process helping you get started.

See the [feature guides](docs/README.md) for details on each part of Sandy.

## Installing Sandy

Download the installer for your platform from the [releases page](https://github.com/Nikcio-labs/sandy/releases):

| Platform | File |
| -------- | ---- |
| macOS (Apple silicon) | `.dmg` |
| macOS (Intel) | `.dmg` |
| Windows | `.msi` or `.exe` |
| Windows (ARM) | `.msi` or `.exe` |
| Linux | `.AppImage`, `.deb`, or `.rpm` |
| Linux (ARM) | `.AppImage`, `.deb`, or `.rpm` |

[Releases page](https://github.com/Nikcio-labs/sandy/releases)

### Verifying a download

Every installer and `SHA256SUMS-<target>` file on the release page has a detached [minisign](https://jedisct1.github.io/minisign/) signature next to it (`<file>.sig`), made with the same release key Sandy's updater trusts. Install `minisign` (`brew install minisign` or `sudo apt install minisign`), download the installer and its `.sig` file into the same folder, and verify it:

```bash
installer="Sandy_<version>_aarch64.dmg"   # the installer you downloaded
base64 -d "$installer.sig" | minisign -Vm "$installer" -x /dev/stdin -P RWQoqjynX9kF452YGlwibveAn+IeZmw9TZdd8Lfm3qVnD8jNZDz58D9V
```

`Signature and comment signature verified` means the file is exactly the one this project's release key signed; do not install it if verification fails. The same key is embedded in `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`), so a verified installer and the automatic updates it installs come from the same publisher. On Windows, run the same command from Git Bash or WSL with minisign's Windows build.

Each release also ships `SHA256SUMS-<target>` files with their own `.sig`. Verifying that signature and then running `sha256sum -c SHA256SUMS-<target>` checks every installer for a platform at once.

Sandy is not notarized by Apple, and its Windows installers have no Authenticode signature, so Gatekeeper or SmartScreen may still warn on first launch. The minisign signature is the publisher check that works on every platform.

## Building from source

Requirements: Node.js 26+, [pnpm](https://pnpm.io) (`corepack enable`), Rust (stable), and the [Tauri system dependencies](https://tauri.app/start/prerequisites/) for your platform. On Ubuntu:

```bash
sudo apt install libwebkit2gtk-4.1-dev libssl-dev libgtk-3-dev \
  libayatana-appindicator3-dev librsvg2-dev libxdo-dev file pkg-config libdbus-1-dev
```

```bash
pnpm install
pnpm tauri dev    # run in development
pnpm tauri build  # produce installers
```

### Windows: `link.exe` errors

The VS Build Tools installer must include the **Desktop development with C++** workload (`winget install Microsoft.VisualStudio.BuildTools`).
