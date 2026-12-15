/**
 * The rail foot is bottom-anchored, so the Settings button above it inherits
 * every height change the foot makes. The version read and the update probe
 * resolve at unrelated times (the probe can land seconds after the window
 * looks settled), which used to insert the whole foot and move Settings up by
 * up to 42px. Sample the button while both reads are pending and after each
 * one settles: it must not move at all.
 */

import { describe, expect, it } from "vite-plus/test";
import { act } from "react";
import { page } from "vite-plus/test/browser";
import App from "../App";
import { installTauri, mountApp } from "./mount";
import { waitFor } from "./wait";

const top = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().top;

const updateManifest = {
  rid: 1,
  currentVersion: "0.1.0",
  version: "0.2.0",
  date: "2026-12-12T00:00:00.000Z",
  body: "Release notes",
  rawJson: {},
};

describe("Rail foot keeps the Settings button in place", () => {
  for (const [label, width, windowHeight] of [
    ["wide rail", 1280, 800],
    ["compact rail", 800, 600],
  ] as const) {
    it(`does not move Settings while version and update settle (${label})`, async () => {
      await page.viewport(width, windowHeight);
      const mock = installTauri();
      let settleVersion!: (value: string) => void;
      let settleUpdate!: (value: unknown) => void;
      // Both reads are IPC/network round trips in the real app; holding them
      // open is the only way to sample the layout before they arrive.
      mock.handle(
        "plugin:app|version",
        () => new Promise<string>((resolve) => (settleVersion = resolve)),
      );
      mock.handle(
        "plugin:updater|check",
        () => new Promise<unknown>((resolve) => (settleUpdate = resolve)),
      );

      const mounted = mountApp(<App />, mock);
      try {
        await waitFor(() => document.querySelector(".navsettings") !== null);
        const pending = top(".navsettings");

        await act(async () => settleVersion("0.1.0"));
        await waitFor(() => document.querySelector(".railversion") !== null);
        const withVersion = top(".navsettings");

        await act(async () => settleUpdate(updateManifest));
        await waitFor(() => document.querySelector(".railversion-link") !== null);
        const withUpdate = top(".navsettings");

        expect(withVersion, `version label moved Settings (${label})`).toBeCloseTo(pending, 0);
        expect(withUpdate, `update marker moved Settings (${label})`).toBeCloseTo(pending, 0);
      } finally {
        mounted.unmount();
        await page.viewport(1280, 800);
      }
    }, 90_000);
  }
});
