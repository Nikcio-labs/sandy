/**
 * The agent step recommends the built-in shell workload: it leads the list,
 * carries a Recommended badge, and explains itself from an info icon.
 */

import { afterAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import CreatePage from "../features/create/components/CreatePage";
import { installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    accessibleName(candidate).includes(label),
  );

const mounted: Mounted[] = [];
afterAll(() => {
  for (const instance of mounted) instance.unmount();
});

describe("create agent step", () => {
  it("leads with the recommended shell workload and explains why", async () => {
    const mock = installTauri();
    mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));

    await waitFor(() => document.querySelector(".provider-list") !== null);
    await waitFor(() => button("Next") !== undefined && !button("Next")!.disabled);
    await act(async () => {
      button("Next")!.click();
      await settle();
    });
    await waitFor(() => document.querySelector(".option") !== null);

    const options = [...document.querySelectorAll<HTMLElement>("label.option")];
    expect(options[0].textContent).toContain("shell");
    expect(options[0].textContent).toContain("Recommended");

    const info = options[0].querySelector<HTMLElement>(".infotip-trigger");
    expect(info, "shell has no info icon").toBeDefined();
    expect(options[0].querySelector(":scope > .option-infotip")).toBeDefined();
    expect(options[0].querySelector(".option-title .infotip")).toBeNull();
    expect(info!.getAttribute("aria-label")).toContain("most freedom");
    expect(info!.getAttribute("aria-label")).toContain("exact tools");

    // The explanation is portaled above the option grid: hovering a card turns
    // it into a stacking context, and the next card would otherwise cover it.
    await act(async () => {
      info!.focus();
      await settle();
    });
    await waitFor(() => document.querySelector(".infotip-bubble") !== null);
    const bubble = document.querySelector<HTMLElement>(".infotip-bubble")!;
    expect(bubble.parentElement).toBe(document.body);
    expect(bubble.textContent).toContain("most freedom");
    const style = getComputedStyle(bubble);
    expect(style.position).toBe("fixed");
    expect(style.visibility).toBe("visible");
    expect(bubble.getBoundingClientRect().width).toBeGreaterThan(0);
  }, 90_000);
});
