import { existsSync, readFileSync, readdirSync } from "node:fs";

const index = readFileSync("docs/README.md", "utf8");
const errors = [];
const guides = new Set(readdirSync("docs/features").filter((file) => file.endsWith(".md")));
for (const entry of readdirSync("src/features", { withFileTypes: true })) {
  const name = entry.name;
  if (!entry.isDirectory() || !/^[a-z][a-z0-9-]*$/.test(name)) {
    errors.push(`Expected a feature directory at src/features/${name}`);
    continue;
  }
  const api = `src/features/${name}/index.ts`;
  const doc = `features/${name}.md`;
  guides.delete(`${name}.md`);
  if (!existsSync(api) || !/^export\s/m.test(readFileSync(api, "utf8"))) {
    errors.push(`Expose the public API of ${name} in ${api}`);
  }
  if (!existsSync(`docs/${doc}`) || !readFileSync(`docs/${doc}`, "utf8").trim()) {
    errors.push(`Document ${name} in docs/${doc}`);
  }
  if (!index.includes(`](${doc})`)) errors.push(`Link ${doc} from docs/README.md`);
}
for (const guide of guides) errors.push(`No matching feature for docs/features/${guide}`);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
}
