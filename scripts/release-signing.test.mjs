import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

// The release workflow cannot be executed by the test suite, so these checks
// guard the property that no build-time code can read the updater key: the
// secret may only appear in the isolated signing job, and that job must not run
// the project's build, test or dependency lifecycle scripts, nor load the
// workspace's pnpm hooks or config dependencies.
const source = readFileSync(new URL("../.github/workflows/release-build.yml", import.meta.url), "utf8");

/**
 * Split the workflow's top-level jobs into their raw source lines.
 * @param {string} text
 * @returns {Map<string, string[]>}
 */
function jobs(text) {
  const lines = text.split("\n");
  const start = lines.indexOf("jobs:");
  assert.notEqual(start, -1, "release-build.yml must declare jobs");
  /** @type {Map<string, string[]>} */
  const result = new Map();
  /** @type {string | undefined} */
  let current;
  for (const line of lines.slice(start + 1)) {
    const header = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (header) {
      current = header[1];
      result.set(current, []);
    } else if (current) {
      result.get(current)?.push(line);
    }
  }
  return result;
}

const byJob = jobs(source);

/**
 * @param {string} name
 * @returns {string}
 */
function body(name) {
  const lines = byJob.get(name);
  assert.ok(lines, `missing job ${name}`);
  // Comment lines above the next job are indented like the current one, and
  // comments should not satisfy a check about what a job actually runs.
  return lines.filter((line) => !line.trimStart().startsWith("#")).join("\n");
}

await test("the real updater key only appears in the signing job", () => {
  for (const name of byJob.keys()) {
    const references = body(name).match(/secrets\.UPDATER_SIGNING_KEY(?:_PASSWORD)?/g) ?? [];
    if (name === "sign") {
      assert.ok(references.length >= 2, "the signing job must read the key and its password");
    } else {
      assert.equal(references.length, 0, `job ${name} must not read the updater signing key`);
    }
  }
});

await test("build jobs sign with a throwaway key generated on the runner", () => {
  const build = body("sandy");
  assert.match(build, /signer generate --ci --write-keys src-tauri\/\.ephemeral-updater\.key/);
  assert.match(build, /TAURI_SIGNING_PRIVATE_KEY: \.ephemeral-updater\.key/);
  assert.doesNotMatch(build, /UPDATER_SIGNING_KEY/);
});

await test("the signing job installs the CLI outside the checkout", () => {
  const sign = body("sign");
  // pnpm loads `.pnpmfile.cjs` and configDependencies from the workspace even
  // under --ignore-scripts, so the install must happen where none of the
  // released commit's pnpm configuration applies.
  assert.match(sign, /cli_dir="\$\{RUNNER_TEMP\}\/tauri-cli"/);
  assert.match(sign, /cd "\$cli_dir"/);
  assert.match(
    sign,
    /pnpm add --save-exact --ignore-scripts --ignore-pnpmfile --ignore-workspace/,
  );
  // The install no longer reads pnpm-workspace.yaml, so it must carry the
  // repository's release-age policy on the command line.
  assert.match(sign, /--config\.minimumReleaseAge=1440/);
  assert.ok(
    sign.indexOf("pnpm add --save-exact") > sign.indexOf('cd "$cli_dir"'),
    "the CLI must be installed after changing out of the checkout",
  );
  assert.doesNotMatch(sign, /pnpm install/);
  assert.match(
    sign,
    /cli="\$\{RUNNER_TEMP\}\/tauri-cli\/node_modules\/@tauri-apps\/cli\/tauri\.js"/,
  );
  assert.match(sign, /node "\$cli" signer sign/);
});

await test("the signing job's Tauri CLI pin matches the repository dependency", () => {
  const pin = /@tauri-apps\/cli@(\d+\.\d+\.\d+)/.exec(body("sign"));
  assert.ok(pin, "the signing job must install an exact Tauri CLI version");
  /** @type {unknown} */
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(manifest && typeof manifest === "object", "package.json must be an object");
  const dependencies = "devDependencies" in manifest ? manifest.devDependencies : undefined;
  assert.ok(dependencies && typeof dependencies === "object", "package.json must declare devDependencies");
  const dependency = "@tauri-apps/cli" in dependencies ? dependencies["@tauri-apps/cli"] : undefined;
  assert.equal(pin[1], dependency);
});

await test("the released tree declares no pnpm hooks or config dependencies", () => {
  const root = new URL("../", import.meta.url);
  // pnpm loads these during an install from the workspace root. The signing
  // job installs elsewhere, and the repository must not reintroduce either.
  assert.equal(existsSync(new URL(".pnpmfile.cjs", root)), false);
  assert.equal(existsSync(new URL(".pnpmfile.mjs", root)), false);
  const workspace = readFileSync(new URL("pnpm-workspace.yaml", root), "utf8");
  assert.doesNotMatch(workspace, /^configDependencies:/m);
});

await test("the signing job executes no project build", () => {
  const sign = body("sign");
  assert.match(sign, /signer sign/);
  assert.match(sign, /--app-version/);
  // The build used to warn when the key did not match the app's pubkey; the
  // signing job must keep that guarantee instead of publishing bad signatures.
  assert.match(sign, /plugins\.updater\.pubkey/);
  assert.doesNotMatch(sign, /tauri build/);
  assert.doesNotMatch(sign, /cargo (?:build|run|test)/);
  assert.doesNotMatch(sign, /pnpm (?:build|dev|test)/);
});

await test("build jobs transfer outputs through run-scoped workflow artifacts", () => {
  const build = body("sandy");
  assert.match(build, /uses: actions\/upload-artifact@[0-9a-f]{40} # v4\./);
  assert.match(build, /name: sandy-\$\{\{ matrix\.target \}\}\$\{\{ matrix\.suffix \}\}/);
  assert.match(build, /path: artifacts\//);
  assert.match(build, /if-no-files-found: error/);
  assert.match(build, /retention-days: \d+/);
  assert.doesNotMatch(build, /gh release upload/);
  assert.doesNotMatch(build, /GH_TOKEN/);
});

await test("the build job cannot write draft-release assets", () => {
  const build = body("sandy");
  assert.doesNotMatch(build, /permissions:/);
  assert.doesNotMatch(build, /contents:\s*write/);
  assert.match(source, /^permissions:\n {2}contents: read$/m);
});

await test("the signing job downloads run artifacts and uploads only after signing", () => {
  const sign = body("sign");
  assert.match(sign, /uses: actions\/download-artifact@[0-9a-f]{40} # v4\./);
  assert.match(sign, /pattern: sandy-\*/);
  assert.match(sign, /path: artifacts/);
  assert.match(sign, /merge-multiple: true/);
  assert.doesNotMatch(sign, /gh release download/);
  const signed = sign.search(/signer sign/);
  const uploaded = sign.search(/gh release upload/);
  assert.ok(signed !== -1, "the signing command must run");
  assert.ok(uploaded > signed, "signatures and bundles must upload after signing");
  assert.match(sign, /--app-version/);
});

await test("the manifest waits until the signing job has uploaded signatures", () => {
  assert.match(body("sign"), /gh release upload "\$\{TAG_NAME\}" --clobber artifacts\/\*/);
  assert.match(body("manifest"), /needs: \[sandy, sign\]/);
});
