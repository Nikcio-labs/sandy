import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// The release workflow cannot be executed by the test suite, so these checks
// guard the property that no build-time code can read the updater key: the
// secret may only appear in the isolated signing job, and that job must not run
// the project's build, test or dependency lifecycle scripts.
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
 * The upload-artifact names the build matrix produces. The signing job keys its
 * expected assets by these names, so the two lists have to be derived from one
 * source and kept in step.
 * @returns {string[]}
 */
function matrixArtifacts() {
  const entries = body("sandy").split(/\n\s*- os:/).slice(1);
  return entries.map((entry) => {
    const target = /target: (\S+)/.exec(entry);
    assert.ok(target, "every matrix entry must name a target");
    const suffix = /suffix: (\S+)/.exec(entry);
    return `sandy-${target[1]}${suffix ? suffix[1] : ""}`;
  });
}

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
  // Merging the legs into one directory would key assets by file name alone
  // and let one leg replace another target's same-named bundle.
  assert.doesNotMatch(sign, /merge-multiple/);
  assert.doesNotMatch(sign, /gh release download/);
  const signed = sign.search(/signer sign/);
  const uploaded = sign.search(/gh release upload/);
  assert.ok(signed !== -1, "the signing command must run");
  assert.ok(uploaded > signed, "signatures and bundles must upload after signing");
  assert.match(sign, /--app-version/);
});

await test("each build leg is validated in its own directory", () => {
  const build = body("sandy");
  const sign = body("sign");
  // A leg's files are only reachable through `artifacts/<artifact-name>/`.
  assert.match(sign, /for dir in artifacts\/\*\//);
  assert.match(sign, /leg="\$\{dir#artifacts\/\}"/);
  assert.match(sign, /Unexpected build artifact/);
  // A leg without its checkums file, or with files the checksums do not cover,
  // is rejected instead of contributing unverified bytes.
  assert.match(sign, /has no \$\{checksums\}/);
  assert.match(sign, /do not list exactly its files/);
  assert.match(sign, /sha256sum -c --quiet/);
  assert.match(sign, /do not match its files/);
  // Every artifact in the upload artifact name, including the Store suffix,
  // must be known and present; otherwise the job cannot claim full coverage.
  assert.match(sign, /Expected \$\{#assets_of\[@\]\} build artifacts/);
  // A leg directory may only hold regular files: the file list and the
  // checksums both skip anything else, and the upload glob would still pick it
  // up.
  assert.match(sign, /which is not a regular file/);
  assert.match(sign, /find "\$dir" -mindepth 1 -maxdepth 1 ! -type f/);
  // The uploaded files stay in their leg directories rather than one glob over
  // a merged directory.
  assert.match(sign, /gh release upload "\$\{TAG_NAME\}" --clobber artifacts\/\*\/\*/);
  // The checksums are named per leg, so the two x86_64 Windows legs do not
  // overwrite each other's file.
  assert.match(build, /SHA256SUMS-\$\{\{ matrix\.target \}\}\$\{\{ matrix\.suffix \}\}/);
});

await test("every build leg has an expected-asset entry and nothing else does", () => {
  const declared = [...body("sign").matchAll(/\["(sandy-[^"]+)"\]=/g)].map((match) => match[1]);
  // A matrix leg with no entry would make the release fail before signing, so
  // the omission has to be caught here instead of in a release run.
  assert.deepEqual(declared.sort((a, b) => a.localeCompare(b)), matrixArtifacts().sort((a, b) => a.localeCompare(b)));
});

await test("a leg cannot contribute another target's asset", () => {
  const sign = body("sign");
  for (const leg of matrixArtifacts()) {
    assert.ok(sign.includes(`["${leg}"]=`), `the signing job must know ${leg}`);
  }
  // The Linux .deb and NSIS installers use `arm64` while the AppImage uses the
  // Go arch name `aarch64`; a generic suffix check would confuse the two
  // targets, so the expected names are spelled out per leg.
  assert.match(sign, /\["sandy-aarch64-unknown-linux-gnu"\]="Sandy_\*_aarch64\.AppImage Sandy_\*_arm64\.deb"/);
  assert.match(sign, /\["sandy-x86_64-unknown-linux-gnu"\]="Sandy_\*_amd64\.AppImage Sandy_\*_amd64\.deb"/);
  assert.match(sign, /\["sandy-x86_64-pc-windows-msvc-microsoft-store"\]="Sandy_\*_x64-setup-microsoft-store\.exe"/);
  // Every file in the leg directory must match a pattern for that leg, and
  // each pattern must resolve to exactly one file.
  assert.match(sign, /which is not an expected \$\{leg#sandy-\} asset/);
  assert.match(sign, /Expected exactly one '\$\{pattern\}'/);
  // The Linux prepare step must not ship the bundler's linuxdeploy tooling,
  // which otherwise collides between the two Linux legs.
  const build = body("sandy");
  assert.match(build, /-name 'Sandy_\*\.AppImage'/);
  assert.match(build, /-name 'Sandy_\*\.deb'/);
  assert.doesNotMatch(build, /-name '\*\.AppImage'/);
  assert.doesNotMatch(build, /-name '\*\.deb'/);
});

await test("duplicate and colliding asset names fail before signing", () => {
  const sign = body("sign");
  // Two legs producing the same file abort the release instead of one
  // overwriting the other during upload.
  assert.match(sign, /both contain '\$\{file\}'/);
  const duplicate = sign.search(/both contain '\$\{file\}'/);
  const signed = sign.search(/signer sign/);
  assert.ok(duplicate !== -1 && duplicate < signed, "collisions must be rejected before signing");
});

await test("the manifest waits until the signing job has uploaded signatures", () => {
  assert.match(body("sign"), /gh release upload "\$\{TAG_NAME\}" --clobber artifacts\/\*\/\*/);
  assert.match(body("manifest"), /needs: \[sandy, sign\]/);
});

// The assertions above read the workflow as text, which cannot tell whether the
// shell actually rejects a bad artifact tree. The next tests run that shell for
// real against fixture trees named like the published v0.8.0 assets, with the
// Tauri CLI and `gh` replaced by stubs, so a mistake in the validation logic
// fails here instead of in a release run.
const PUBLISHED_LEGS = {
  "sandy-aarch64-apple-darwin": ["Sandy_0.8.0_aarch64.dmg", "Sandy-aarch64-apple-darwin.app.tar.gz"],
  "sandy-x86_64-apple-darwin": ["Sandy_0.8.0_x64.dmg", "Sandy-x86_64-apple-darwin.app.tar.gz"],
  "sandy-aarch64-pc-windows-msvc": ["Sandy_0.8.0_arm64_en-US.msi", "Sandy_0.8.0_arm64-setup.exe"],
  "sandy-x86_64-pc-windows-msvc": ["Sandy_0.8.0_x64_en-US.msi", "Sandy_0.8.0_x64-setup.exe"],
  "sandy-x86_64-pc-windows-msvc-microsoft-store": ["Sandy_0.8.0_x64-setup-microsoft-store.exe"],
  "sandy-x86_64-unknown-linux-gnu": ["Sandy_0.8.0_amd64.AppImage", "Sandy_0.8.0_amd64.deb"],
  "sandy-aarch64-unknown-linux-gnu": ["Sandy_0.8.0_aarch64.AppImage", "Sandy_0.8.0_arm64.deb"],
};

// The updater bundles the published release carries a `.sig` for. The Store
// installer is not one: `*-setup-microsoft-store.exe` does not end in
// `-setup.exe`.
const SIGNED = [
  "Sandy-aarch64-apple-darwin.app.tar.gz",
  "Sandy-x86_64-apple-darwin.app.tar.gz",
  "Sandy_0.8.0_arm64_en-US.msi",
  "Sandy_0.8.0_x64_en-US.msi",
  "Sandy_0.8.0_arm64-setup.exe",
  "Sandy_0.8.0_x64-setup.exe",
  "Sandy_0.8.0_aarch64.AppImage",
  "Sandy_0.8.0_amd64.AppImage",
];

const KEY_ID = Buffer.from("0011223344556677", "hex");

/**
 * A minisign box: an algorithm tag, the key id, then the payload. `key_id()` in
 * the signing job decodes the second line and reads bytes 2-10, so this is all
 * the stubbed CLI and pubkey need to look like a matching key pair.
 * @param {string} comment
 * @param {number} length
 * @returns {string}
 */
function minisignBox(comment, length) {
  const payload = Buffer.concat([Buffer.from([0x45, 0x64]), KEY_ID, Buffer.alloc(length)]);
  return `untrusted comment: ${comment}\n${payload.toString("base64")}\n`;
}

/**
 * The signing job's shell exactly as GitHub runs it.
 * @returns {string}
 */
function signStepShell() {
  const lines = source.split("\n");
  const step = lines.indexOf("      - name: Sign updater artifacts");
  assert.notEqual(step, -1, "the signing job must have a sign step");
  const run = lines.indexOf("        run: |", step);
  assert.notEqual(run, -1, "the sign step must run shell commands");
  /** @type {string[]} */
  const shell = [];
  for (const line of lines.slice(run + 1)) {
    if (!line.startsWith("          ")) break;
    shell.push(line.slice(10));
  }
  return `${shell.join("\n")}\n`;
}

/**
 * Rewrite each leg's `SHA256SUMS-*` from what its directory now holds, the way
 * the build job's checksum step does.
 * @param {string} artifacts
 */
function hashLegs(artifacts) {
  for (const leg of Object.keys(PUBLISHED_LEGS)) {
    const dir = join(artifacts, leg);
    const names = readdirSync(dir).filter((name) => !name.startsWith("SHA256SUMS-"));
    const lines = names.map((name) => {
      const digest = createHash("sha256").update(readFileSync(join(dir, name))).digest("hex");
      // `sha256sum` writes binary-mode entries (`*name`) on the Windows legs.
      const separator = leg.includes("windows") ? " *" : "  ";
      return `${digest}${separator}${name}`;
    });
    writeFileSync(join(dir, `SHA256SUMS-${leg.slice("sandy-".length)}`), `${lines.join("\n")}\n`);
  }
}

/**
 * Run the sign step over a fixture artifact tree.
 * @param {{ before?: (artifacts: string) => void, after?: (artifacts: string) => void }} [hooks]
 *   `before` runs before the legs are hashed, `after` once their checksums exist
 * @returns {{ status: number | null, output: string, uploads: string[][] }}
 */
function runSignStep(hooks = {}) {
  const root = mkdtempSync(join(tmpdir(), "sandy-sign-"));
  try {
    const bin = join(root, "bin");
    const work = join(root, "work");
    const artifacts = join(work, "artifacts");
    const log = join(root, "gh.log");
    const pubkey = join(root, "pubkey");
    mkdirSync(bin);
    mkdirSync(join(work, "src-tauri"), { recursive: true });
    writeFileSync(log, "");
    // `tauri.conf.json` carries the base64 minisign public key, as in the app.
    writeFileSync(pubkey, Buffer.from(minisignBox("minisign public key", 32)).toString("base64"));
    writeFileSync(
      join(work, "src-tauri", "tauri.conf.json"),
      JSON.stringify({ plugins: { updater: { pubkey: readFileSync(pubkey, "utf8") } } }),
    );
    // The Tauri CLI and `gh` are stubbed: the shell under test must not need a
    // real key, a real signature, or network access.
    writeFileSync(
      join(bin, "node"),
      `#!/usr/bin/env bash
set -euo pipefail
if [ "$1" = "-p" ]; then cat "$PUBKEY_FILE"; exit 0; fi
for last; do :; done
printf '%s' '${Buffer.from(minisignBox("signature from tauri secret key", 64)).toString("base64")}' > "$last.sig"
`,
      { mode: 0o755 },
    );
    writeFileSync(
      join(bin, "gh"),
      `#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$GH_LOG"
`,
      { mode: 0o755 },
    );

    for (const [leg, names] of Object.entries(PUBLISHED_LEGS)) {
      const dir = join(artifacts, leg);
      mkdirSync(dir, { recursive: true });
      for (const name of names) writeFileSync(join(dir, name), `${leg}/${name}`);
    }
    hooks.before?.(artifacts);
    hashLegs(artifacts);
    hooks.after?.(artifacts);

    const script = join(root, "sign.sh");
    writeFileSync(script, signStepShell());
    const result = spawnSync("bash", [script], {
      cwd: work,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        PUBKEY_FILE: pubkey,
        GH_LOG: log,
        TAG_NAME: "v0.8.0",
        GH_TOKEN: "stub",
        GH_REPO: "stub/stub",
        TAURI_SIGNING_PRIVATE_KEY: "stub",
        TAURI_SIGNING_PRIVATE_KEY_PASSWORD: "stub",
      },
    });
    const uploads = readFileSync(log, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split(" "));
    return { status: result.status, output: `${result.stdout}${result.stderr}`, uploads };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

await test("the signing shell accepts the published asset names and uploads only those", { skip: process.platform !== "linux" }, () => {
  const { status, output, uploads } = runSignStep();
  assert.equal(status, 0, output);
  assert.equal(uploads.length, 1, "the release must be written exactly once");
  const [command, , tag, , ...files] = uploads[0];
  assert.equal(command, "release");
  assert.equal(tag, "v0.8.0");
  const expected = [
    ...Object.values(PUBLISHED_LEGS).flat(),
    ...Object.keys(PUBLISHED_LEGS).map((leg) => `SHA256SUMS-${leg.slice("sandy-".length)}`),
    ...SIGNED.map((name) => `${name}.sig`),
  ].sort((a, b) => a.localeCompare(b));
  // Every argument is a validated asset or the signature made for it: no merged
  // directory, no bundler tooling, nothing unvalidated.
  const uploaded = files.map((path) => path.split("/").pop() ?? "").sort((a, b) => a.localeCompare(b));
  assert.deepEqual(uploaded, expected);
});

await test("the signing shell rejects a leg that contributes another target's asset", { skip: process.platform !== "linux" }, () => {
  const { status, output, uploads } = runSignStep({
    before: (artifacts) => {
      writeFileSync(join(artifacts, "sandy-x86_64-unknown-linux-gnu", "Sandy_0.8.0_x64-setup.exe"), "planted");
    },
  });
  assert.equal(status, 1, output);
  assert.match(output, /'Sandy_0\.8\.0_x64-setup\.exe', which is not an expected x86_64-unknown-linux-gnu asset/);
  assert.equal(uploads.length, 0, "a rejected tree must not reach the release");
});

await test("the signing shell rejects bundler tooling beside a bundle", { skip: process.platform !== "linux" }, () => {
  const { status, output } = runSignStep({
    before: (artifacts) => {
      writeFileSync(join(artifacts, "sandy-aarch64-unknown-linux-gnu", "linuxdeploy-plugin-appimage.AppImage"), "helper");
    },
  });
  assert.equal(status, 1, output);
  assert.match(output, /not an expected aarch64-unknown-linux-gnu asset/);
});

await test("the signing shell rejects bytes the build did not hash", { skip: process.platform !== "linux" }, () => {
  const { status, output } = runSignStep({
    after: (artifacts) => {
      writeFileSync(join(artifacts, "sandy-x86_64-apple-darwin", "Sandy_0.8.0_x64.dmg"), "swapped after hashing");
    },
  });
  assert.equal(status, 1, output);
  assert.match(output, /Checksums for 'sandy-x86_64-apple-darwin' do not match its files/);
});

await test("the signing shell rejects a leg without checksums and a leg with an extra entry", { skip: process.platform !== "linux" }, () => {
  const missing = runSignStep({
    after: (artifacts) => {
      rmSync(join(artifacts, "sandy-x86_64-apple-darwin", "SHA256SUMS-x86_64-apple-darwin"));
    },
  });
  assert.equal(missing.status, 1, missing.output);
  assert.match(missing.output, /has no SHA256SUMS-x86_64-apple-darwin/);

  const directory = runSignStep({
    after: (artifacts) => {
      mkdirSync(join(artifacts, "sandy-aarch64-apple-darwin", "Sandy.app"));
    },
  });
  assert.equal(directory.status, 1, directory.output);
  assert.match(directory.output, /contains 'Sandy\.app', which is not a regular file/);
});

await test("the signing shell requires every build leg", { skip: process.platform !== "linux" }, () => {
  const { status, output } = runSignStep({
    after: (artifacts) => {
      rmSync(join(artifacts, "sandy-aarch64-pc-windows-msvc"), { recursive: true });
    },
  });
  assert.equal(status, 1, output);
  assert.match(output, /Expected 7 build artifacts under artifacts\/, found 6/);
});
