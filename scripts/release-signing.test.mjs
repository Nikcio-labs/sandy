import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// The release workflow cannot be executed by the test suite, so these checks
// guard the property that no build-time code can read the updater key: the
// secret may only appear in the isolated signing job, and that job must not run
// the project's build, test or dependency lifecycle scripts.
const source = readFileSync(new URL("../.github/workflows/release-build.yml", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const tauriConfig = readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8");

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

await test("the signing job executes no project build", () => {
  const sign = body("sign");
  assert.match(sign, /pnpm install --frozen-lockfile --ignore-scripts/);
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

await test("the signing job signs every distributed asset, not only updater bundles", () => {
  const sign = body("sign");
  // The signed list is every artifact except signatures. An extension
  // allowlist here is how the .dmg/.deb/rpm first installs went unsigned.
  assert.match(sign, /find artifacts -maxdepth 1 -type f ! -name '\*\.sig'/);
  assert.match(sign, /for asset in "\$\{assets\[@\]\}"/);
  assert.match(sign, /signer sign \\\n\s+--app-version "\$version" "\$asset"/);
  assert.doesNotMatch(sign, /for bundle in/);
});

await test("every installer a user downloads is built and reaches the signing job", () => {
  const build = body("sandy");
  // Linux: all three bundles `tauri build --bundles all` produces.
  for (const bundle of ["*.AppImage", "*.deb", "*.rpm"]) {
    assert.ok(build.includes(`-name '${bundle}'`), `${bundle} must be published and signed`);
  }
  assert.match(build, /-name '\*\.dmg'/);
  assert.match(build, /msi\/\*\.msi/);
  assert.match(build, /nsis\/\*-setup\.exe/);
  // The Store leg renames its setup executable, so it is only signed because
  // the signer takes every file rather than the names above.
  assert.match(build, /\$\(\$store\.BaseName\)-microsoft-store/);
});

await test("the README tells users how to verify an installer with the updater key", () => {
  assert.match(readme, /base64 -d "\$installer\.sig" \| minisign -Vm "\$installer" -x \/dev\/stdin -P /);
  // `plugins.updater.pubkey` is the whole minisign public-key file, base64
  // encoded; its second line is the key that `minisign -P` takes. Decoding the
  // config here keeps README and updater from drifting onto different keys.
  const pubkey = tauriConfig.match(/"pubkey":\s*"([^"]+)"/);
  assert.ok(pubkey, "tauri.conf.json must configure plugins.updater.pubkey");
  const updaterKey = Buffer.from(pubkey[1], "base64").toString("utf8").trim().split("\n")[1];
  assert.ok(updaterKey && readme.includes(updaterKey), "README must verify against plugins.updater.pubkey");
  assert.match(readme, /SHA256SUMS-/);
  // The platform-signing gap has to stay visible: the minisign signature is
  // not notarization and adds no Authenticode signature.
  assert.match(readme, /not notarized/);
  assert.match(readme, /Authenticode/);
});
