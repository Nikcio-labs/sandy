# Storybook and visual review

Run `pnpm install --frozen-lockfile` and `pnpm storybook` with Node 26. Open `http://localhost:6006`. Storybook reloads the rendered examples as you edit the app.

- **Foundations** reads the property names from `src/styles/theme.css` and shows their resolved values. Add tokens there. The icon gallery follows the app's icon registry.
- **Components** shows shared controls in isolation. Try typing in the combobox, dismissing a notification, or switching the sandbox sunrise. Stories with editable inputs also expose them in Controls.
- **Windows** mounts Sandy against the in-memory [testing mode](testing-mode.md) bridge. These stories exercise the real feature components together, including dialogs and nested panes. Actions use synthetic data. Switch stories or remount to start over.

The desktop shell uses warm off-white surfaces, dark ink, and a clay accent for the main action. Status always has a text label. Use the shared button, panel, field, and type styles. Motion should explain a transition or confirm an action. Verify the same interaction with reduced motion enabled: no information should depend on movement.

## Reviewing a pull request

The **Storybook** workflow builds the PR merge result and its base with their own lockfiles. It captures every indexed story in Chromium on the same runner, using a fixed clock, reduced motion and local fonts. This catches indirect changes such as a token affecting multiple dialogs. No snapshot commits on the main branches, service tokens or external accounts are needed.

A follow-up **Visual review comment** workflow posts one sticky comment on the pull request when the screenshots change. It lists the added, changed and removed stories and embeds the base, PR and highlighted difference images for each, so the comparison can be reviewed in place. Later pushes update that same comment and any duplicates are removed; it never adds a second comment. When the screenshots settle back to no changes the existing comment says so, and a pull request that never changes visuals gets no comment at all. The images live on a disposable `visual-review/pr-<number>` branch that is deleted when the pull request closes.

Open the check's workflow summary for the changed story IDs, or download **visual-review** from the workflow run and open `index.html` for the full side-by-side view. Added and removed stories have only one image. The first run against a base without Storybook and manual workflow runs show every story as added. Visual differences are for review; broken builds, failed interactions and browser errors fail the check. The **storybook** artifact contains the interactive PR build; serve its extracted directory with a local HTTP server.

## Local checks and coverage

```sh
pnpm exec playwright install chromium
pnpm build-storybook
pnpm visual
```

Open `visual-review/index.html`. To compare with another checkout, first run `pnpm build-storybook` there and pass its built directory: `pnpm visual /path/to/other/storybook-static`. Both directories are generated and ignored by Git.

For a new component or visible state, add a named story to `src/test/stories/` in the same PR. Storybook discovers `src/**/*.stories.tsx` automatically. Keep story IDs stable for comparisons. Use the real components, wait for the intended UI in `play`, and make sure it is in view, including content inside scrollable dialogs.

Window sizes come from `src-tauri/tauri.conf.json`. Use the `compact`, `setup` or `splash` story tag to capture the minimum main window, setup or splash size respectively, and set the matching `globals.viewport.value` for the live preview. Screenshots show the final state; use live Storybook for timing and hover feedback.
