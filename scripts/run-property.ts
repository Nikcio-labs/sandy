import * as fc from "fast-check";
import { expect, type Browser } from "playwright/test";
import { windows } from "../.storybook/viewports.ts";
import { properties, type Property } from "../src/test/stories/properties.ts";
import { checks } from "../src/test/properties/checks.ts";
import { prepareApp } from "../src/test/properties/prepare.ts";
import { assertInvariants } from "../src/test/properties/fuzz.ts";

export async function runProperty(
  browser: Browser,
  base: string,
  kind: "app" | "storybook",
  key: Property,
  { seed, numRuns, path }: { seed: number; numRuns: number; path?: string },
) {
  const { rule, story } = properties[key];
  const preset =
    key === "pendingSignIn"
      ? "login"
      : story.startsWith("windows-setup--")
        ? "setup"
        : story.startsWith("windows-updates--")
          ? "update"
          : "ready";
  const override =
    key === "errors"
      ? { stop_sandbox: { error: "Stop unavailable" } }
      : key === "disabled"
        ? { set_secret: { pending: true } }
        : key === "pendingSignIn"
          ? { login: { pending: true } }
          : undefined;
  const hash = override ? `#overrides=${encodeURIComponent(JSON.stringify(override))}` : "";
  const url =
    kind === "app"
      ? `${base}?testing=${preset}${hash}`
      : `${base}iframe.html?id=${story}&viewMode=story`;
  console.log(`[${kind}/${key}] seed=${seed} runs=${numRuns} ${rule}`);
  const property = checks[key](async (drive) => {
    // Shrinks must start with a clean bridge, update session and remembered Open method.
    const page = await browser.newPage({
      viewport: preset === "setup" || preset === "login" ? windows.setup : windows.desktop,
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(5000);
    const errors: Error[] = [];
    page.on("pageerror", (error) => errors.push(error));
    try {
      await page.goto(url);
      if (kind === "app") {
        await expect(page.getByRole("button", { name: "Testing mode" })).toBeVisible();
        await prepareApp(page, key);
      } else {
        await page.waitForSelector("html[data-story-result]");
        await expect(page.locator("html")).toHaveAttribute("data-story-result", "success");
      }
      await assertInvariants(page);
      await drive(page);
      await assertInvariants(page);
      expect(errors).toEqual([]);
    } finally {
      await page.close();
    }
  });
  const result = await fc.check(property, { seed, numRuns, path, endOnFailure: !!path });
  if (result.failed) {
    throw new Error(
      `${key}: ${String(result.errorInstance)}\nCounterexample: ${fc.stringify(result.counterexample)}\nReplay: FC_SEED=${seed} FC_RUNS=${numRuns} FC_PATH=${result.counterexamplePath} pnpm test:properties ${kind} ${key}`,
    );
  }
}
