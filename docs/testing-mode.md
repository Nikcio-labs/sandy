# Testing mode

Testing mode runs the real Sandy UI in an ordinary browser against synthetic command data. It replaces the Tauri IPC bridge with the fixtures in `src/test`, so the app starts without the desktop shell, the `sbx` CLI, Docker Sandboxes, GitHub, or an update server. Use it to review a surface, reproduce a failure, or walk a flow without building the app.

It is a development tool, not a supported way to run Sandy. The alternate entry point is injected only by the Vite dev server, and the harness refuses to start when it detects a Tauri webview. Production builds and the desktop app never include it.

## Start

```bash
pnpm dev --host 127.0.0.1
```

Then open:

<http://127.0.0.1:1420/?testing=ready>

The `testing` query parameter selects a preset and is required; without it the normal desktop entry starts and cannot talk to the missing Tauri backend. The URL fragment is reserved for command overrides (see below). The dev server uses a strict port; if 1420 is already taken, pass `--port <free port>` and use that port in the URL.

## Presets

| Preset | What it shows |
| ------ | ------------- |
| `ready` | Setup complete, with a running sandbox and a stopped sandbox on the dashboard. |
| `empty` | Setup complete, with no sandboxes. |
| `setup` | The `sbx` CLI is missing, so the setup window opens at the install step. |
| `login` | The CLI is installed but signed out, so the setup window opens at the sign-in step. |
| `restart` | An `sbx` upgrade left the previous daemon running, so the main window shows a restart error with a **Restart service** action. |
| `clipboard` | Setup complete, with clipboard image pasting off, so the main window shows the one-time tip. |
| `update` | Setup complete, with version 0.2.0 available from the updater. |
| `error` | Setup complete, but the sandbox list rejects, so the dashboard shows its load error in the status strip. |

The setup and login presets open the setup window by default. Every other preset opens the main window. The presets can be walked forward: installing from the setup window makes the fixture CLI appear, restarting the service clears the daemon mismatch, signing in makes it signed in, lifecycle buttons change the in-memory sandbox states, and downloading the fake update moves it through progress to ready. The templates library, settings, secrets, provider configuration, and one-time tip dismissal are stateful too, so their dialogs and flows can be exercised.

`pnpm test:properties app` starts an isolated testing-mode server and drives the real controls with generated examples in Chromium. See [Property-based checks](storybook.md#property-based-checks) to compare a run with Storybook or reproduce a failing sequence.

## Choose a window

Add `window` to render a specific window instead of the preset's default:

```text
http://127.0.0.1:1420/?testing=setup&window=setup
http://127.0.0.1:1420/?testing=ready&window=main
http://127.0.0.1:1420/?testing=ready&window=splash
```

The accepted values are `main`, `setup`, and `splash`. Testing mode renders one window at a time. **Finish setup** and **Start using Sandy** switch views in the same tab, preserving simulated data. With a complete setup the wizard hands off immediately to the dashboard. Native window positioning and visibility still need a desktop check.

## The Testing mode button

With testing mode active, a small **Testing mode** button sits at the bottom of the page. It opens a dialog where you can:

- choose a preset and a window;
- enter command overrides as JSON;
- **Apply and reload** the current page with those choices written to the URL;
- **Reset** to return to the `ready` preset with no overrides.

Both actions reload because the preset and overrides are applied once at startup, before the app is imported.

## Command overrides

Overrides answer individual Tauri commands differently from the preset. They live in the URL fragment so they survive a reload and are never sent to the dev server:

```text
http://127.0.0.1:1420/?testing=ready#overrides=<encodeURIComponent(JSON.stringify(...))>
```

The value is a JSON object keyed by command name. Each value must be one of:

| Shape | Effect |
| ----- | ------ |
| `{ "result": ... }` | Resolves the command with that JSON value. The value is cloned for each call. |
| `{ "error": "message" }` | Rejects the command with an error carrying that message. |
| `{ "pending": true }` | Never resolves, so the UI stays in its loading state. |

Overrides are applied after the preset's handlers, so they win, and they stay in force for the whole page session unless you replace them with `setOverrides` or reload with a different fragment. A forced list result therefore keeps winning even after a UI action changes the in-memory data. For example, this empty result replaces the ready preset's sandbox list:

```text
http://127.0.0.1:1420/?testing=ready#overrides=%7B%22sandboxes%22%3A%7B%22result%22%3A%5B%5D%7D%7D
```

Use the backend's command names, such as `sandboxes`, `check_setup`, or `start_sandbox`. `window.sandyTesting.calls` shows the names the UI actually invokes; names that are never called have no effect. A malformed override in the URL fragment, an unknown preset, or an unknown window replaces the page with a "Testing mode failed" message and a reset link.

### Change overrides without reloading

`window.sandyTesting.setOverrides` swaps the handlers for future calls while the app keeps running:

```js
window.sandyTesting.setOverrides({ sandboxes: { error: "offline" } })
```

Press the sandbox list's refresh control: the request fails, and the dashboard keeps its last known rows with the refresh notice in the fixed-height strip below the page head. The rows, board, and inspector stay where they are — a quick way to inspect the stale-rows state. Each call replaces the whole override map rather than merging with it. It only changes future calls: it does not touch the URL, reload the page, or reset state already rendered.

```js
window.sandyTesting.setOverrides({})
```

Restores the preset's handlers for later calls, so the next refresh succeeds again (unless the preset itself is failing). It does not re-apply overrides from the URL fragment; a reload does that. If a command is already pending, replacing its handler cannot settle the existing promise — reload the page to clear a `{ "pending": true }` state.

## Reloading and state

Every reload rebuilds the preset fixtures. In-memory changes made through the UI — start, stop, restart, remove, create, sign in, install, dismiss a tip, download — are discarded. Reloading also restores the URL's override map exactly as written; editing the fragment in the address bar reloads the page. To keep a state across reloads, put it in the URL override; to change it temporarily, use `setOverrides`.

## Inspecting calls

`window.sandyTesting.calls` is an array of the mocked command names, in invocation order:

```js
window.sandyTesting.calls
// ["check_setup", "plugin:event|listen", "sandboxes", ...]
```

It records names only — no arguments, results, or secrets — so it is safe to copy into a bug report. It starts empty on every reload and includes Tauri plugin calls as well as Sandy commands.

## Limits

- Everything is synthetic. The harness never runs `sbx`, reaches GitHub or an update server, touches the filesystem, or opens a terminal. Do not treat its responses as evidence of real CLI or network behavior.
- Copy buttons are not mocked: they write to the browser's clipboard through `navigator.clipboard`, so they depend on browser permissions and focus.
- Use only synthetic names, paths, and values in presets, overrides, and screenshots. Never paste real credentials or personal data into a testing URL.
- For the repeatable browser verification workflow and when to fall back to a packaged build, use the [verify-sandy skill](../.agents/skills/verify-sandy/SKILL.md).
