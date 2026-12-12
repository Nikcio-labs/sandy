// The Tauri CLI refuses to build when the npm and Rust sides of Tauri are on
// different major/minor releases — a failure that otherwise only shows up in
// the release build. This check reads the same resolved versions from the
// lockfiles so the drift fails CI at pull-request time.
import { readFileSync } from "node:fs";

/** @type {unknown} */
const manifest = JSON.parse(
  readFileSync(
    new URL("../packages/external/node_modules/@tauri-apps/api/package.json", import.meta.url),
    "utf8",
  ),
);
if (
  !manifest ||
  typeof manifest !== "object" ||
  !("version" in manifest) ||
  typeof manifest.version !== "string"
) {
  throw new Error("Missing version in the installed Tauri API manifest");
}
const apiVersion = manifest.version;

const cargoLock = readFileSync(new URL("../src-tauri/Cargo.lock", import.meta.url), "utf8");
// The name and version lines sit together inside the crate's [[package]]
// block; anchoring on the quoted name keeps tauri-build and tauri-plugin-*
// entries from matching.
const crateMatch = cargoLock.match(/\[\[package\]\]\s+name = "tauri"\s+version = "([^"]+)"/);
if (!crateMatch) {
  console.error("Could not find the tauri crate version in src-tauri/Cargo.lock");
  process.exit(1);
}
const crateVersion = crateMatch[1];

const [apiMajor, apiMinor] = apiVersion.split(".");
const [crateMajor, crateMinor] = crateVersion.split(".");
if (apiMajor !== crateMajor || apiMinor !== crateMinor) {
  console.error(
    `Tauri version mismatch: tauri (v${crateVersion}) : @tauri-apps/api (v${apiVersion}).` +
      " The Tauri CLI requires both on the same major/minor release.",
  );
  process.exit(1);
}
console.log(`Tauri versions aligned: tauri v${crateVersion}, @tauri-apps/api v${apiVersion}`);
