/**
 * Accessibility scans for the create wizard's later steps (agent choice,
 * mixins, review), the settings panes, and the rail's update shortcut —
 * surfaces with option cards, switch controls, dense forms, and navigation
 * the step-1 dialog scan cannot reach.
 */

import { expect, describe, it, beforeAll, afterAll } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import { installTauri, mountApp, desktopViewport, type Mounted } from "./mount";
import { runAxe, formatViolations } from "./axe";
import { waitFor, settle } from "./wait";
import type { TauriMock } from "./tauri-mock";

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(async () => {
  tauri = installTauri();
  await desktopViewport();
});

afterAll(() => {
  mounted?.unmount();
});

const expectNoViolations = async (label: string) => {
  const violations = await runAxe(label);
  expect(violations, `${label}:\n${formatViolations(violations)}`).toEqual([]);
};

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

const clickButton = async (label: string) => {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    accessibleName(candidate).includes(label),
  );
  expect(button, `no button labelled ${label}`).toBeDefined();
  await act(async () => {
    button!.click();
    await settle();
  });
};

/** Open the create wizard and run discovery so the agent options render. */
const openAgentStep = async () => {
  mounted?.unmount();
  mounted = mountApp(<App />, tauri);
  await waitFor(() => document.querySelector(".rail button") !== null);
  await clickButton("Create sandbox");
  await waitFor(() => document.querySelector(".catalog-page") !== null);
  // The providers step loads the saved toggles; no editor save is involved.
  await waitFor(() => document.querySelector(".provider-list") !== null);
  const next = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
    accessibleName(button).includes("Next"),
  );
  await waitFor(() => next !== undefined && !next.disabled);
  await clickButton("Next");
  await waitFor(() => document.querySelector('.option input[type="radio"]') !== null);
};

/** Choose a built-in v3 agent so the mixin step exercises the real v3 mixins. */
const chooseAgent = async (name: string) => {
  const option = [...document.querySelectorAll<HTMLElement>("label.option")].find((candidate) =>
    candidate.querySelector(".option-title")?.textContent?.includes(name),
  );
  const input = option?.querySelector<HTMLInputElement>('input[type="radio"]');
  expect(input, `no agent option labelled ${name}`).toBeDefined();
  await act(async () => {
    input!.click();
    await settle();
  });
};

describe("Create wizard steps", () => {
  it("agent step has no violations", async () => {
    await openAgentStep();
    await expectNoViolations("create wizard agent step");
  }, 90_000);

  it("mixin step has no violations", async () => {
    await openAgentStep();
    await chooseAgent("claude");
    await clickButton("Choose tools");
    await waitFor(() => document.querySelector('.tool-option input[type="checkbox"]') !== null);
    const node = [...document.querySelectorAll<HTMLElement>("label.tool-option")].find(
      (candidate) => candidate.querySelector("strong")?.textContent === "Node.js / PNPM",
    );
    const rust = [...document.querySelectorAll<HTMLElement>("label.tool-option")].find(
      (candidate) => candidate.querySelector("strong")?.textContent === "Rust / cargo",
    );
    expect(node, "no node mixin in catalog").toBeDefined();
    expect(rust, "no rust mixin in catalog").toBeDefined();
    await act(async () => {
      node!.click();
      rust!.click();
      await settle();
    });
    const rustToggle = [...document.querySelectorAll<HTMLElement>("li.mixin-card")]
      .find((card) => card.querySelector(".mixin-card-title-row strong")?.textContent === "Rust / cargo")
      ?.querySelector<HTMLButtonElement>(".mixin-card-toggle");
    expect(rustToggle, "no rust expand button").toBeDefined();
    await act(async () => {
      rustToggle!.click();
      await settle();
    });
    await waitFor(() => document.querySelector(".mixin-card.expanded") !== null);
    await expectNoViolations("create wizard mixin step");
  }, 90_000);

  it("mcp step has no violations", async () => {
    await openAgentStep();
    await chooseAgent("claude");
    await clickButton("Choose tools");
    await clickButton("Choose MCP servers");
    await waitFor(() => document.querySelector(".mcp-step .catalog-mcp") !== null);
    await expectNoViolations("create wizard mcp step");
  }, 90_000);

  it("review step has no violations", async () => {
    await openAgentStep();
    await chooseAgent("claude");
    await clickButton("Choose tools");
    await clickButton("Choose MCP servers");
    await waitFor(() => document.querySelector(".mcp-step") !== null);
    await clickButton("Review template");
    await waitFor(() => document.querySelector(".review-step") !== null);
    await expectNoViolations("create wizard review step");
    await clickButton("Add main workspace");
    await clickButton("Add additional workspace");
    await clickButton("Advanced");
    await waitFor(() => document.querySelector(".review-advanced-drawer") !== null);
    await expectNoViolations("create wizard review step with workspaces and advanced sidebar");
  }, 90_000);
});

describe("Settings panes", () => {
  it("kit providers pane has no violations", async () => {
    mounted?.unmount();
    mounted = mountApp(<App />, tauri);
    await waitFor(() => document.querySelector(".rail button") !== null);
    await clickButton("Settings");
    await waitFor(() => document.querySelector(".settingslinks") !== null);
    await clickButton("Kit providers");
    await waitFor(() => document.querySelector(".pane") !== null);
    await expectNoViolations("settings providers");
  }, 90_000);

  it("sandbox settings pane has no violations", async () => {
    mounted?.unmount();
    mounted = mountApp(<App />, tauri);
    await waitFor(() => document.querySelector(".rail button") !== null);
    await clickButton("Settings");
    await waitFor(() => document.querySelector(".settingslinks") !== null);
    await clickButton("Sandbox settings");
    await waitFor(() => document.querySelector(".pane") !== null);
    await expectNoViolations("settings sandbox");
  }, 90_000);

  it("advanced pane has no violations", async () => {
    mounted?.unmount();
    mounted = mountApp(<App />, tauri);
    await waitFor(() => document.querySelector(".rail button") !== null);
    await clickButton("Settings");
    await waitFor(() => document.querySelector(".settingslinks") !== null);
    await clickButton("Advanced");
    await waitFor(() => document.querySelector(".pane") !== null);
    await expectNoViolations("settings advanced");
  }, 90_000);

  it("update changelog dialog has no violations", async () => {
    mounted?.unmount();
    // An announced update carries its release notes as the manifest body.
    // The fixture mixes markdown the dialog must render with hostile markup
    // the sanitizer must strip: the notes are unsigned manifest metadata, so
    // this is the behavior the dialog's safety rests on.
    tauri.handle("plugin:updater|check", () => ({
      rid: 1,
      currentVersion: "0.1.0",
      version: "9.9.9",
      body: [
        "## Highlights",
        "",
        "<script>alert(1)</script>",
        "",
        "- Faster startup",
        "",
        'See the <img src=x alt="screenshot" onerror="window.__pwned = true"> and the',
        "[release notes](https://example.com) or [not](javascript:alert(1)).",
      ].join("\n"),
    }));
    mounted = mountApp(<App />, tauri);
    try {
      await waitFor(() => document.querySelector(".rail button") !== null);
      await clickButton("Settings");
      // The card auto-checks once per app session: in a fresh page the offer
      // appears on its own, in a warm one (earlier tests already checked) the
      // manual check button drives the same flow.
      await waitFor(
        () =>
          document.querySelector(".update-offer") !== null ||
          [...document.querySelectorAll("button")].some((button) =>
            button.textContent?.includes("Check for updates"),
          ),
      );
      const manualCheck = [...document.querySelectorAll("button")].find((button) =>
        button.textContent?.includes("Check for updates"),
      );
      if (manualCheck) {
        await act(async () => {
          manualCheck.click();
          await settle();
        });
      }
      await clickButton("See changes");
      await waitFor(() => document.querySelector(".changelog-body h2") !== null);
      // Real Chromium page, so this is the production sanitizer behavior:
      // markdown renders, active content and script URIs do not survive.
      const body = document.querySelector(".changelog-body")!;
      expect(body.querySelector("script")).toBeNull();
      expect(body.querySelector("img[onerror]")).toBeNull();
      expect(body.querySelector("a[href^='javascript:']")).toBeNull();
      expect(body.querySelector("a[href='https://example.com']")).not.toBeNull();
      await expectNoViolations("update changelog dialog");
    } finally {
      tauri.handle("plugin:updater|check", () => null);
    }
  }, 90_000);
});

describe("Rail update shortcut", () => {
  it("opens the Updates card from a pane when an update is available", async () => {
    mounted?.unmount();
    const previousCheck = tauri.handlers.get("plugin:updater|check")!;
    tauri.handle("plugin:updater|check", () => ({
      rid: 1,
      currentVersion: "0.1.0",
      version: "9.9.9",
      date: "2026-12-12T00:00:00.000Z",
      body: "Release notes",
      rawJson: {},
    }));
    mounted = mountApp(<App />, tauri);
    try {
      await waitFor(() => document.querySelector(".railupdate") !== null);
      const shortcut = document.querySelector<HTMLButtonElement>(".railversion-link");
      expect(shortcut?.tagName, "no rail update shortcut").toBe("BUTTON");
      const name = shortcut!.getAttribute("aria-label")!;
      const visibleVersion = shortcut!.textContent!;
      expect(name).toContain(visibleVersion);
      expect(name).toContain("update available");
      expect(name).toContain("Open Settings");

      const foot = document.querySelector(".railfoot")!;
      const box = foot.getBoundingClientRect();
      // The whole strip under the rule must hit the shortcut, so the space
      // around the small version label stays clickable.
      const corners: [number, number][] = [
        [box.left + 2, box.top + 3],
        [box.right - 2, box.bottom - 2],
      ];
      for (const [x, y] of corners) {
        expect(document.elementFromPoint(x, y), `dead spot at ${x},${y}`).toBe(shortcut);
      }

      await act(async () => {
        (document.elementFromPoint(...corners[1]) as HTMLElement).click();
        await settle();
      });
      await waitFor(() => document.querySelector(".settings-stack") !== null);
      expect(document.querySelector(".settings-stack")?.textContent).toContain("Updates");

      await clickButton("Advanced");
      await waitFor(() => document.querySelector(".pane") !== null);
      const activeShortcut = document.querySelector<HTMLButtonElement>(".railversion-link");
      expect(activeShortcut, "shortcut missing while Settings is active").not.toBeNull();
      await act(async () => {
        activeShortcut!.click();
        await settle();
      });
      await waitFor(() => document.querySelector(".settings-stack") !== null);
      expect(document.querySelector(".pane")).toBeNull();
      expect(
        document.querySelector('.rail button[aria-current="page"]')?.textContent,
      ).toContain("Settings");
      await expectNoViolations("settings from rail update shortcut");
    } finally {
      tauri.handle("plugin:updater|check", previousCheck);
    }
  }, 90_000);

  it("keeps the version label inert without an update", async () => {
    mounted?.unmount();
    const previousCheck = tauri.handlers.get("plugin:updater|check")!;
    tauri.handle("plugin:updater|check", () => null);
    mounted = mountApp(<App />, tauri);
    try {
      await waitFor(() => document.querySelector(".railversion") !== null);
      const label = document.querySelector(".railversion");
      expect(label?.tagName).toBe("SPAN");
      expect(document.querySelector(".railversion-link")).toBeNull();
      expect(document.querySelector(".railupdate")).toBeNull();
      expect(
        [...document.querySelectorAll("button")].some((button) =>
          (button.getAttribute("aria-label") ?? button.textContent ?? "").includes(
            "update available",
          ),
        ),
      ).toBe(false);
      await expectNoViolations("rail without an update");
    } finally {
      tauri.handle("plugin:updater|check", previousCheck);
    }
  }, 90_000);
});
