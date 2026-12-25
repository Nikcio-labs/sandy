import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parse } from "yaml";

/**
 * @typedef {{ target: string }} Target
 * @typedef {{ name: string, run?: string, uses?: string, if?: string, with?: Record<string, unknown>, env?: Record<string, string> }} Step
 * @typedef {{ steps: Step[], needs?: string | string[], permissions?: unknown, strategy?: { matrix: { include: Target[] } } }} Job
 */
const source = readFileSync(new URL("../.github/workflows/release-build.yml", import.meta.url), "utf8");
const { jobs, permissions } = /** @type {{ jobs: Record<string, Job>, permissions: unknown }} */ (parse(source));
const { sandy, sign, manifest } = jobs;

/**
 * @param {Job} job
 * @param {string} name
 */
function step(job, name) {
  const found = job.steps.find((entry) => entry.name === name);
  assert.ok(found, `missing step: ${name}`);
  return found;
}

/** @param {Job} job */
function commands(job) {
  return job.steps.map(({ run }) => run).join("\n").replace(/^\s*#.*$/gm, "");
}

const stage = step(sign, "Stage release assets");
const signer = step(sign, "Sign updater artifacts");

await test("only the signing step receives the real key, after staging succeeds", () => {
  assert.equal(signer.env?.TAURI_SIGNING_PRIVATE_KEY, "${{ secrets.UPDATER_SIGNING_KEY }}");
  assert.equal(signer.env?.TAURI_SIGNING_PRIVATE_KEY_PASSWORD, "${{ secrets.UPDATER_SIGNING_KEY_PASSWORD }}");
  assert.equal(source.match(/secrets\.UPDATER_SIGNING_KEY/g)?.length, 2);
  assert.equal(sign.needs, "sandy");
  assert.equal(stage.env?.TAG_NAME, "${{ inputs.tag }}");
  assert.equal(signer.env?.TAG_NAME, stage.env?.TAG_NAME);
  assert.ok(sign.steps.indexOf(stage) < sign.steps.indexOf(signer));
  assert.deepEqual(manifest.needs, ["sandy", "sign"]);
});

await test("the signing job executes no project build and signs before uploading", () => {
  const shell = commands(sign);
  assert.match(shell, /pnpm install --frozen-lockfile --ignore-scripts/);
  assert.doesNotMatch(shell, /tauri build|cargo (?:build|run|test)|pnpm (?:build|dev|test)|gh release download/);
  assert.match(shell, /plugins\.updater\.pubkey/);
  assert.match(shell, /signer sign.*--app-version/s);
  assert.ok(shell.indexOf("gh release upload") > shell.indexOf("signer sign"));
});

await test("builds use a throwaway key and can only upload run artifacts", () => {
  assert.deepEqual(permissions, { contents: "read" });
  assert.equal(sandy.permissions, undefined);
  assert.doesNotMatch(JSON.stringify(sandy), /GH_TOKEN|UPDATER_SIGNING_KEY/);
  const shell = commands(sandy);
  assert.doesNotMatch(shell, /gh release upload|SHA256SUMS/);
  assert.match(shell, /signer generate --ci --write-keys src-tauri\/\.ephemeral-updater\.key/);
  for (const name of ["Build regular installers", "Build Microsoft Store installer"]) {
    assert.equal(step(sandy, name).env?.TAURI_SIGNING_PRIVATE_KEY, ".ephemeral-updater.key");
  }
  const regular = step(sandy, "Upload build artifacts");
  const rebundle = step(sandy, "Build Microsoft Store installer");
  const store = step(sandy, "Upload Microsoft Store artifact");
  assert.ok(sandy.steps.indexOf(regular) < sandy.steps.indexOf(rebundle));
  assert.ok(sandy.steps.indexOf(rebundle) < sandy.steps.indexOf(store));
  assert.equal(rebundle.if, "matrix.target == 'x86_64-pc-windows-msvc'");
  assert.equal(store.if, rebundle.if);
  assert.match(rebundle.run ?? "", /tauri bundle .*--bundles nsis --config src-tauri\/tauri.microsoftstore.conf.json/);
  assert.equal(regular.with?.path, "artifacts/");
  assert.equal(store.with?.path, "store-artifacts/");
  for (const upload of [regular, store]) {
    assert.match(upload.uses ?? "", /^actions\/upload-artifact@[0-9a-f]{40}$/);
    assert.equal(upload.with?.["if-no-files-found"], "error");
    assert.ok(upload.with?.["retention-days"]);
  }
});

// Published names vary by bundler, even for the same CPU architecture.
const assets = {
  "aarch64-apple-darwin": ["Sandy_0.9.0_aarch64.dmg", "Sandy-aarch64-apple-darwin.app.tar.gz"],
  "x86_64-apple-darwin": ["Sandy_0.9.0_x64.dmg", "Sandy-x86_64-apple-darwin.app.tar.gz"],
  "aarch64-pc-windows-msvc": ["Sandy_0.9.0_arm64_en-US.msi", "Sandy_0.9.0_arm64-setup.exe"],
  "x86_64-pc-windows-msvc": ["Sandy_0.9.0_x64_en-US.msi", "Sandy_0.9.0_x64-setup.exe"],
  "x86_64-pc-windows-msvc-microsoft-store": ["Sandy_0.9.0_x64-setup-microsoft-store.exe"],
  "x86_64-unknown-linux-gnu": ["Sandy_0.9.0_amd64.AppImage", "Sandy_0.9.0_amd64.deb"],
  "aarch64-unknown-linux-gnu": ["Sandy_0.9.0_aarch64.AppImage", "Sandy_0.9.0_arm64.deb"],
};

await test("each matrix build downloads into its own directory", () => {
  const regular = step(sandy, "Upload build artifacts");
  const store = step(sandy, "Upload Microsoft Store artifact");
  const targets = sandy.strategy?.matrix.include.flatMap(({ target }) => {
    const uploads = target === "x86_64-pc-windows-msvc" ? [regular, store] : [regular];
    return uploads.map((upload) => String(upload.with?.name).replace("${{ matrix.target }}", target));
  });
  assert.deepEqual(targets?.sort(), Object.keys(assets).map((target) => `sandy-${target}`).sort());
  const download = step(sign, "Download build artifacts");
  assert.match(download.uses ?? "", /^actions\/download-artifact@[0-9a-f]{40}$/);
  assert.deepEqual(download.with, { pattern: "sandy-*", path: "artifacts" });
  assert.ok(sign.steps.indexOf(download) < sign.steps.indexOf(stage));
});

const linux = { skip: process.platform !== "linux" };
const env = { PATH: process.env.PATH, TAG_NAME: "v0.9.0" };

/** @param {import("node:test").TestContext} t */
function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), "sandy-release-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  return cwd;
}

await test("Linux packaging leaves linuxdeploy helpers out of the build artifact", linux, (t) => {
  const cwd = workspace(t);
  const target = "x86_64-unknown-linux-gnu";
  const bundle = join(cwd, "src-tauri/target", target, "release/bundle");
  const [image, deb] = assets[target];
  for (const dir of ["appimage", "deb"]) mkdirSync(join(bundle, dir), { recursive: true });
  writeFileSync(join(bundle, "appimage", image), "app");
  writeFileSync(join(bundle, "appimage/linuxdeploy-plugin-appimage.AppImage"), "helper");
  writeFileSync(join(bundle, "deb", deb), "deb");
  const { run } = step(sandy, "Prepare artifacts (Linux)");
  assert.ok(run);
  execFileSync("bash", ["-ec", run.replaceAll("${{ matrix.target }}", target)], { cwd, env });
  assert.deepEqual(readdirSync(join(cwd, "artifacts")).sort(), [image, deb]);
});

/** @param {import("node:test").TestContext} t */
function downloads(t) {
  const cwd = workspace(t);
  for (const [target, names] of Object.entries(assets)) {
    const dir = join(cwd, "artifacts", `sandy-${target}`);
    mkdirSync(dir, { recursive: true });
    for (const name of names) writeFileSync(join(dir, name), target);
  }
  return cwd;
}

/** @param {string} cwd */
function stageAssets(cwd) {
  assert.ok(stage.run);
  execFileSync("bash", ["-ec", stage.run], { cwd, env, stdio: "pipe" });
}

await test("the release contains only Sandy assets and version-bound updater signatures", linux, (t) => {
  const cwd = downloads(t);
  stageAssets(cwd);

  // Use the pinned CLI with a disposable key. Only the GitHub upload is stubbed.
  symlinkSync(new URL("../node_modules", import.meta.url), join(cwd, "node_modules"));
  mkdirSync(join(cwd, "src-tauri"));
  const config = { plugins: { updater: { pubkey: "key.pub" } } };
  writeFileSync(join(cwd, "src-tauri/tauri.conf.json"), JSON.stringify(config));
  const cli = "node_modules/@tauri-apps/cli/tauri.js";
  execFileSync("node", [cli, "signer", "generate", "--ci", "-w", "key"], { cwd, env, stdio: "pipe" });
  const key = readFileSync(join(cwd, "key"), "utf8");
  assert.ok(signer.run);
  execFileSync("bash", ["-ec", `gh() { printf '%s\\n' "$@" >> upload; }\n${signer.run}`], {
    cwd,
    env: { ...env, TAURI_SIGNING_PRIVATE_KEY: key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: "" },
  });
  const args = readFileSync(join(cwd, "upload"), "utf8").trim().split("\n");
  assert.deepEqual(args.slice(0, 4), ["release", "upload", env.TAG_NAME, "--clobber"]);
  const files = Object.values(assets).flat().map((name) => `release/${name}`);
  const signatures = files
    .filter((path) => /(\.AppImage|\.app\.tar\.gz|\.msi|-setup\.exe)$/.test(path))
    .map((path) => `${path}.sig`);
  assert.deepEqual(args.slice(4).sort(), [...files, ...signatures].sort());
  for (const file of signatures) {
    const box = Buffer.from(readFileSync(join(cwd, file), "utf8"), "base64").toString();
    assert.match(box, /^trusted comment: .*version:0\.9\.0$/m);
  }
});

/** @type {Record<string, (dir: string) => void>} */
const invalid = {
  "another target's installer": (dir) => writeFileSync(join(dir, "Sandy_0.9.0_x64-setup.exe"), "foreign"),
  "a bundler helper": (dir) => writeFileSync(join(dir, "linuxdeploy-plugin-appimage.AppImage"), "helper"),
  "a missing build": (dir) => rmSync(dir, { recursive: true }),
  "an unknown build": (dir) => mkdirSync(join(dir, "../sandy-unknown")),
  "a missing package": (dir) => rmSync(join(dir, "Sandy_0.9.0_arm64.deb")),
  "a package for a different version": (dir) =>
    renameSync(join(dir, "Sandy_0.9.0_arm64.deb"), join(dir, "Sandy_0.8.0_arm64.deb")),
  "a symlink instead of a package": (dir) => {
    const deb = join(dir, "Sandy_0.9.0_arm64.deb");
    rmSync(deb);
    symlinkSync("Sandy_0.9.0_aarch64.AppImage", deb);
  },
};

for (const [reason, change] of Object.entries(invalid)) {
  await test(`staging rejects ${reason} before signing`, linux, (t) => {
    const cwd = downloads(t);
    change(join(cwd, "artifacts/sandy-aarch64-unknown-linux-gnu"));
    assert.throws(() => stageAssets(cwd), { status: 1 });
  });
}
