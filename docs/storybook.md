# Storybook and visual review

Run `pnpm install --frozen-lockfile` and `pnpm storybook` with Node 26. Open `http://localhost:6006`. Storybook reloads the rendered examples as you edit the app.

- **Foundations** reads the property names from `src/styles/theme.css` and shows their resolved values. Add tokens there. The icon gallery follows the app's icon registry.
- **Components** shows shared controls in isolation: text, textarea, select, path, secret, search, combobox, checkbox, radio, switch and option-card inputs, including valid and invalid field states and an open select dropdown. The textarea samples include a monospaced editor that grows with its content. Try typing in the combobox, dismissing a notification, or switching the sandbox sunrise. Stories with editable inputs also expose them in Controls.
- Fields validate as you type. An invalid value gets a red border and an inline explanation; a valid one gets a green border. Empty optional fields stay neutral, and prefilled forms stay quiet until the field is edited, blurred, or a submit attempt is made.
- **Windows** mounts Sandy against the in-memory [testing mode](testing-mode.md) bridge. Stories are grouped by the flow they belong to: **Setup**, **Dashboard**, **Create**, **Connect**, **Templates**, **MCP servers**, **Settings**, and **Updates**. They exercise the real feature components together, including dialogs and nested panes. Actions use synthetic data. Switch stories or remount to start over.
- **Windows → MCP servers** covers the catalog at both window sizes, provider settings, custom setup, sign-in and saved registrations. **Sandbox Picker** and **Template Selection** show how the same registrations are used across features.

The desktop shell uses warm off-white surfaces, dark ink, and a clay accent for the main action. Status always has a text label. Use the shared button, panel, field, and type styles. Motion should explain a transition or confirm an action. Verify the same interaction with reduced motion enabled: no information should depend on movement.

## Local checks and coverage

```sh
pnpm exec playwright install chromium
pnpm build-storybook
pnpm visual
```

Open `visual-review/index.html`. To compare with another checkout, first run `pnpm build-storybook` there and pass its built directory: `pnpm visual /path/to/other/storybook-static`. Both directories are generated and ignored by Git.

For a new component or visible state, add a named story to `src/test/stories/` in the same PR. Storybook discovers `src/**/*.stories.tsx` automatically. Keep story IDs stable for comparisons; a deliberate change to a story's group title renames its ID. Use the real components, wait for the intended UI in `play`, and make sure it is in view, including content inside scrollable dialogs.

Window sizes come from `src-tauri/tauri.conf.json`. Use the `compact`, `setup` or `splash` story tag to capture the minimum main window, setup or splash size respectively, and set the matching `globals.viewport.value` for the live preview. Screenshots show the final state; use live Storybook for timing and hover feedback.
