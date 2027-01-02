import { strict as assert } from "node:assert";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { collectUsage } from "./usage.ts";

function writeFixtureFiles(root: string, files: Record<string, string>) {
  for (const [relPath, content] of Object.entries(files)) {
    const full = join(root, relPath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content, "utf8");
  }
}

await test("collectUsage tracks tokens, aliases, components, icons, and classes while excluding tests and comments", () => {
  const root = mkdtempSync(join(tmpdir(), "sandy-usage-"));
  try {
    writeFixtureFiles(root, {
      "src/styles/theme.css": `
        :root {
          --surface: #ffffff;
          --surface-sunken: #efeee9;
          --field-disabled: var(--surface-sunken);
          --unused-token: #123456;
          /* --commented-token: #000000; */
        }
      `,
      "src/styles/panel.css": `
        .panel {
          background: var(--surface);
          /* color: var(--unused-token); */
        }
      `,
      "src/common/components/Icon.tsx": `
        import type { ReactNode } from "react";
        const paths = {
          box: <path d="M0 0h10" />,
          "arrow-up": <path d="M5 1v8" />,
          globe: <circle cx="12" cy="12" r="9" />,
          unused: <path d="M1 1" />,
        } satisfies Record<string, ReactNode>;
        export type IconName = keyof typeof paths;
        export default function Icon({ name }: { name: IconName }) {
          return <svg data-name={name}>{paths[name]}</svg>;
        }
      `,
      "src/common/components/Button.tsx": `
        export function PrimaryButton() { return <button className="btn primary">Go</button>; }
        export function UnusedButton() { return <button className="btn">No</button>; }
        export default function DefaultWidget() { return null; }
      `,
      "src/common/components/Banner.tsx": `
        export function ErrorBanner() { return <div className="banner error">Err</div>; }
      `,
      "src/common/components/ErrorBanner.tsx": `
        export function ErrorBanner() { return <div className="banner error">Err</div>; }
      `,
      "src/features/dashboard/components/Page.tsx": `
        import DefaultWidget, { PrimaryButton as GoButton } from "../../../common/components/Button";
        import type { UnusedButton } from "../../../common/components/Button";
        import { type UnusedButton as UB } from "../../../common/components/Button";
        import Icon from "../../../common/components/Icon";
        // import { UnusedButton } from "../../../common/components/Button";
        // <Icon name="unused" />
        export function Page({ active }: { active: boolean }) {
          const style = active ? "btn ink" : "btn small";
          return (
            <div className="banner">
              <p>Don't break quote scanning with var(--surface)</p>
              <Icon name="box" />
              <Icon name={active ? "arrow-up" : "box"} />
              <button className={style}>Action</button>
              <GoButton />
              <DefaultWidget />
              <span className={["badge", active ? "pill" : ""].join(" ")} />
            </div>
          );
        }
      `,
      "src/features/settings/components/Nav.tsx": `
        import Icon, { type IconName } from "../../../common/components/Icon";
        const items: { icon: IconName; title: string }[] = [
          { icon: "globe", title: "Global" },
        ];
        export function Nav() {
          return items.map((item) => (
            <div key={item.title} title="unused">
              <Icon name={item.icon} />
            </div>
          ));
        }
      `,
      "src/features/other/NoIconImport.tsx": `
        export const label = "unused";
        export const url = "https://example.com";
      `,
      "src/test/StoryFixture.tsx": `
        import { UnusedButton } from "../common/components/Button";
        import Icon from "../common/components/Icon";
        export function Fixture() {
          return <div style={{ color: "var(--unused-token)" }} className="skeleton"><UnusedButton /><Icon name="unused" /></div>;
        }
      `,
      "src/features/dashboard/Page.test.tsx": `
        import { UnusedButton } from "../../common/components/Button";
        export { UnusedButton };
      `,
    });

    const report = collectUsage(root);

    assert.deepEqual(
      report.tokens["--surface"].files.map((entry) => entry.file),
      ["src/features/dashboard/components/Page.tsx", "src/styles/panel.css"],
    );
    assert.deepEqual(report.tokens["--surface-sunken"].files, []);
    assert.deepEqual(report.tokens["--surface-sunken"].aliases, ["--field-disabled"]);
    assert.deepEqual(report.tokens["--unused-token"].files, []);
    assert.deepEqual(report.tokens["--unused-token"].aliases, []);
    assert.equal(report.tokens["--commented-token"], undefined);

    assert.deepEqual(
      report.components["src/common/components/Button.tsx#PrimaryButton"].files.map((e) => e.file),
      ["src/features/dashboard/components/Page.tsx"],
    );
    assert.deepEqual(
      report.components["src/common/components/Button.tsx#default"].files.map((e) => e.file),
      ["src/features/dashboard/components/Page.tsx"],
    );
    assert.deepEqual(
      report.components["src/common/components/Button.tsx#UnusedButton"].files,
      [],
    );

    assert.deepEqual(
      Object.keys(report.icons),
      ["box", "arrow-up", "globe", "unused"],
    );
    assert.deepEqual(
      report.icons.box.map((e) => e.file),
      ["src/features/dashboard/components/Page.tsx"],
    );
    assert.deepEqual(
      report.icons["arrow-up"].map((e) => e.file),
      ["src/features/dashboard/components/Page.tsx"],
    );
    assert.deepEqual(
      report.icons.globe.map((e) => e.file),
      ["src/features/settings/components/Nav.tsx"],
    );
    assert.deepEqual(report.icons.unused, []);

    assert.deepEqual(
      report.classes[".btn.ink"].map((e) => e.file),
      ["src/features/dashboard/components/Page.tsx"],
    );
    assert.deepEqual(
      report.classes[".badge.pill"].map((e) => e.file),
      ["src/features/dashboard/components/Page.tsx"],
    );
    assert.deepEqual(
      report.classes[".banner"].map((e) => e.file),
      ["src/features/dashboard/components/Page.tsx"],
    );
    assert.deepEqual(report.classes[".skeleton"], []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

await test("collectUsage runs on the Sandy repository without counting test files", () => {
  const repoRoot = fileURLToPath(new URL("..", import.meta.url));
  const report = collectUsage(repoRoot);

  assert.ok(Object.keys(report.tokens).length > 50, "expected tokens from theme.css");
  assert.ok(Object.keys(report.icons).length > 40, "expected icons from Icon.tsx");
  assert.ok(
    "src/common/components/Button.tsx#Button" in report.components === false,
    "sanity check on component keys",
  );
  assert.ok("src/common/components/Avatar.tsx#Avatar" in report.components);

  const allFiles = [
    ...Object.values(report.tokens).flatMap((token) => token.files.map((e) => e.file)),
    ...Object.values(report.components).flatMap((comp) => comp.files.map((e) => e.file)),
    ...Object.values(report.icons).flatMap((entries) => entries.map((e) => e.file)),
    ...Object.values(report.classes).flatMap((entries) => entries.map((e) => e.file)),
  ];
  assert.ok(allFiles.length > 0);
  assert.ok(allFiles.every((file) => !file.startsWith("src/test/")));
  assert.ok(allFiles.every((file) => !/\.(test|stories)\.[^/]+$/.test(file)));
});
