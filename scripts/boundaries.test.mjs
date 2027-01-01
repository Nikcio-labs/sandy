import { strict as assert } from "node:assert";
import { test } from "node:test";
import { violation } from "./boundaries.mjs";

await test("colocated stories and properties can use fixtures without exposing them to app code", () => {
  const component = "src/features/dashboard/components/SandboxList";
  assert.equal(violation(`${component}.stories.tsx`, "../../../test/stories/screen"), undefined);
  assert.equal(
    violation(`${component}.properties.ts`, "../../../test/properties/support.ts"),
    undefined,
  );
  assert.ok(violation(`${component}.stories.tsx`, "../../settings/components/Secrets"));
  for (const source of [
    "./SandboxList.stories",
    "./SandboxList.properties.ts",
    "./SandboxList.rules",
    "./SandboxList.story-helpers",
    "../../../test/fixtures",
  ]) {
    assert.ok(violation(`${component}.tsx`, source));
  }
});

await test("slices can compose public APIs but cannot reach into a sibling", () => {
  const page = "src/features/dashboard/components/Page.tsx";
  assert.equal(violation(page, "../hooks/refresh"), undefined);
  assert.equal(violation(page, "../../connect"), undefined);
  assert.ok(violation(page, "../../connect/components/Dialog"));
  assert.ok(violation(page, "../hooks/../../connect/private.ts?raw"));
  assert.ok(violation("src/App.tsx", "./features/dashboard/components/Page"));
  assert.ok(violation("src/common/ui.ts", "../features/dashboard"));
  assert.ok(violation("src/domain/kit.ts", "../common/ui"));
  assert.ok(violation(page, "../../../App"));
});

await test("only mapping boundaries access desktop clients and wire contracts", () => {
  const page = "src/features/setup/index.ts";
  const client = "packages/external/src/ipc.ts";
  assert.equal(violation(client, "@tauri-apps/api/core"), undefined);
  assert.equal(violation("src/domain/ipc/catalog.ts", "@sandy/external"), undefined);
  assert.equal(violation("src/common/platform.ts", "@sandy/external/desktop"), undefined);
  assert.ok(violation(client, "../../../src/domain/catalog"));
  assert.ok(violation(page, "@tauri-apps/api/core"));
  assert.ok(violation(page, "@sandy/external"));
  assert.ok(violation(page, "../../../packages/external/src/ipc"));
  assert.ok(violation(page, "../../domain/ipc/catalog"));
});
