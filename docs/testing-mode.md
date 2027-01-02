# Testing mode

Testing mode runs the real Sandy UI in a browser against synthetic command handlers from `src/test`, with no Tauri shell, `sbx`, GitHub, or updater server. Vite injects it only in dev/test; production builds exclude it and it refuses to start inside a Tauri webview.

## Start

```bash
pnpm dev --host 127.0.0.1
```

Open `http://127.0.0.1:1420/?testing=ready`. The `testing` query param is required. If port `1420` is busy, pass `--port <free port>`.

## Presets

| Preset | State |
| ------ | ----- |
| `ready` | Setup complete; one running and one stopped sandbox. |
| `empty` | Setup complete; no sandboxes. |
| `setup` | `sbx` missing; opens setup window at install step. |
| `login` | `sbx` installed but signed out; opens setup window at sign-in step. |
| `restart` | Daemon version mismatch; shows **Restart service** alert. |
| `clipboard` | Setup complete with `clipboard.imagePaste` off; shows one-time tip. |
| `update` | Setup complete with update `0.2.0` available. |
| `error` | Setup complete; `sandboxes` read rejects in the status strip. |

Add `&window=main|setup|splash` to override the default window. In-memory state persists across actions within one tab and resets on reload.

Use the bottom **Testing mode** button to switch presets/windows, edit JSON command overrides, **Apply and reload**, or **Reset** to `ready`.

## Command overrides

Pass overrides in the URL fragment so they survive reload and stay client-side:

```text
http://127.0.0.1:1420/?testing=ready#overrides=<encodeURIComponent(JSON.stringify(...))>
```

Each key is a Tauri command name mapped to one shape:

| Shape | Effect |
| ----- | ------ |
| `{ "result": ... }` | Resolves with a clone of the JSON value. |
| `{ "error": "message" }` | Rejects with that error message. |
| `{ "pending": true }` | Never resolves (holds loading state). |

Overrides win over preset handlers until replaced or reloaded. Invalid JSON, unknown presets, or unknown windows show a reset screen.

### Live overrides and call inspection

Swap handlers without reloading via the browser console (replaces the whole map; pending promises cannot settle until reload):

```js
window.sandyTesting.setOverrides({ sandboxes: { error: "offline" } })
window.sandyTesting.setOverrides({}) // restore preset handlers
```

Inspect invoked command names in order (names only, no args or secrets):

```js
window.sandyTesting.calls
// ["check_setup", "plugin:event|listen", "sandboxes", ...]
```

## Limits

- Responses are synthetic and never run `sbx`, hit GitHub/updater servers, touch disk, or open terminals.
- Copy buttons call the real browser `navigator.clipboard` API and depend on focus/permissions.
- Use synthetic names, paths, and values only.
- See [verify-sandy](../.agents/skills/verify-sandy/SKILL.md) for repeatable browser verification flows, and `pnpm test:properties app` in [Storybook](storybook.md#property-based-checks) for generated checks.
