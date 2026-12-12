---
name: verify-sandy
description: Run Sandy's browser testing mode end to end, with an automatic doctor gate and Playwright proof that stops the seeded web sandbox. Use when proving Sandy UI behavior or reproducing a dashboard, setup, or settings issue.
---

# Verify Sandy

Testing mode serves the real React UI with Tauri IPC replaced by in-memory fixtures. Read the [feature map](features/README.md) first. Exercise every mapped entry point relevant to the change; report missing preconditions as failures rather than dropping steps. See [testing mode](../../../docs/testing-mode.md) for custom states.

## Launch

Install once: `pnpm install --frozen-lockfile`, then `pnpm exec playwright install chromium`.

Full proof (Vite + headless Chromium in one process on a free loopback port, always cleaned up):

```bash
node .agents/skills/verify-sandy/verify.mjs
```

For humans, `pnpm dev --host 127.0.0.1` then open `http://127.0.0.1:1420/?testing=ready` (the `testing` query is required). Scenarios: `ready` (`web` running, `experiments` stopped), `empty`, `setup` (CLI missing), `login` (signed out), `restart` (sbx updated, daemon restart error on the dashboard), `clipboard` (the one-time image-paste tip), `update`, `error`. `setup`/`login` use the setup window and hand off after install/sign-in. The docked **Testing mode** button (outside `#root`) switches presets; Reset returns to `ready`.

## Doctor

Run this read-only check first if anything looks off. It also runs automatically before each journey:

```bash
node .agents/skills/verify-sandy/verify.mjs doctor
node .agents/skills/verify-sandy/verify.mjs doctor setup
```

The doctor checks `window.sandyTesting`, the Testing mode button, the expected fixture, command names, and page/console errors. It defaults to `ready` and accepts all seven scenarios.

## Drive

The full proof stops `web`: open its inspector, click **Stop**, then wait for row/inspector **Stopped**, toast `Stopped web.`, Stop disabled, Start available, and `stop_sandbox` in the report calls.

For another journey, `withSandy(scenario, drive)`; doctor, report, and teardown are automatic:

```js
// Run with node --input-type=module from the repo root.
import assert from "node:assert/strict";
import { withSandy } from "./.agents/skills/verify-sandy/verify.mjs";

await withSandy("ready", async ({ page, capture, report }) => {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /Sandbox settings/ }).click();
  const toggle = page.getByRole("switch", { name: "clipboard.imagePaste" });
  await toggle.waitFor();
  await capture("before");
  await toggle.click();
  await page.getByRole("switch", { name: "clipboard.imagePaste", checked: false }).waitFor();
  assert(await page.evaluate(() => window.sandyTesting.calls.includes("set_setting")));
  report.action = "Settings > Sandbox settings > toggle clipboard.imagePaste";
  report.expected = "switch off and set_setting called";
  await capture("after");
});
```

`capture("before")` writes `before.png`; `capture("after")` writes `after.png`; `report` fields merge into `report.json`. Always set `report.action`. Drive real controls by role/label, never internal setters or fixture mutation. Use URL overrides or `window.sandyTesting.setOverrides` only for failure/pending states.

## Evidence

The printed OS temp directory `sandy-proof-<unique>/` contains `before.png`, `after.png`, `report.json` with `calls`, `externalRequests`, and `errors`, plus `failure.png` when the page is still available.

Proof standards: capture the action and resulting state; prove the side effect through a second user-visible view and the matching command (`stop_sandbox`, `set_setting`, ...), not just a toast. Assert command membership (plugin names included), not an exact array. Check `externalRequests` contains only expected boundary traffic. Testing mode is a Tauri-IPC mock; keep native/CLI smoke tests on a disposable profile separate.

## Cleanup

`verify.mjs` owns the Vite server and browser and tears them down on every path, including failure. It never deletes evidence and never kills by process name. Inspect `failure.png` and `report.json` before rerunning.

## Helpers

`withSandy(scenario, drive)` runs launch, doctor, the `drive` callback, report, and cleanup, and returns the report. The callback receives `{ page, capture, report }`.

For a manual preview, use a separate port and browser profile per run. Stop only your own foreground server with Ctrl+C.
