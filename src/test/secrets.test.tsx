import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { SecretListDto } from "../domain/ipc/secrets";
import Secrets from "../features/settings/components/Secrets";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;

beforeAll(async () => {
  await desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
  );

const click = async (element: Element | null | undefined, label: string) => {
  expect(element, `no control ${label}`).toBeDefined();
  await act(async () => {
    (element as HTMLElement).click();
    await settle(20);
  });
};

const typeValue = async (value: string) => {
  const input = [...document.querySelectorAll<HTMLInputElement>("input")].find(
    (candidate) => candidate.type === "password",
  );
  expect(input, "no secret input").toBeDefined();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(20);
  });
};

const githubList = (preview: string): SecretListDto => ({
  secrets: [{ scope: "global", type: "service", name: "github", secret: preview }],
  customSecrets: [],
  shadowedServices: [],
  envOnlyCount: 0,
});

const emptyList = (): SecretListDto => ({
  secrets: [],
  customSecrets: [],
  shadowedServices: [],
  envOnlyCount: 0,
});

describe("secrets re-read after a write", () => {
  it("shows the stored preview after a save that lands during a slow refresh", async () => {
    const mock = installTauri();
    let secrets = githubList("****1111");
    let reads = 0;
    mock.handle("list_secrets", () => {
      reads += 1;
      if (reads === 1) return structuredClone(secrets);
      const snapshot = structuredClone(secrets);
      // The pre-write manual refresh answers from its older snapshot on a cold
      // read; the post-write read is warm. The slower read must not win.
      const delay = reads === 2 ? 500 : 10;
      return new Promise((resolve) => setTimeout(() => resolve(snapshot), delay));
    });
    mock.handle("set_secret", (args) => {
      expect(`${String(args.scope)}:${String(args.name)}`).toBe("global:github");
      secrets = githubList("****2222");
      return "Stored";
    });
    mounted = mountApp(<Secrets />, mock);

    await waitFor(() => document.body.innerText.includes("****1111"));
    await click(button("Refresh"), "Refresh");
    await click(button("Set value"), "Set value");
    await typeValue("ghp_new");
    await click(button("Set secret"), "Set secret");

    await waitFor(() => document.body.innerText.includes("****2222"));
    expect(reads).toBe(3);

    // Let the slow, pre-write response land: it is superseded and ignored.
    await settle(600);
    expect(document.body.innerText).toContain("****2222");
    expect(document.body.innerText).not.toContain("****1111");
  }, 90_000);

  it("removes the row after a removal that lands during a slow refresh", async () => {
    const mock = installTauri();
    let secrets = githubList("****1111");
    let reads = 0;
    mock.handle("list_secrets", () => {
      reads += 1;
      if (reads === 1) return structuredClone(secrets);
      const snapshot = structuredClone(secrets);
      const delay = reads === 2 ? 500 : 10;
      return new Promise((resolve) => setTimeout(() => resolve(snapshot), delay));
    });
    mock.handle("remove_secret", (args) => {
      expect(`${String(args.scope)}:${String(args.name)}`).toBe("global:github");
      secrets = emptyList();
      return "Removed";
    });
    mounted = mountApp(<Secrets />, mock);

    await waitFor(() => document.body.innerText.includes("****1111"));
    await click(button("Refresh"), "Refresh");
    await click(button("Remove"), "Remove");
    await click(button("Remove secret"), "Remove secret");

    await waitFor(() => !document.body.innerText.includes("github"));
    expect(reads).toBe(3);

    // The slow pre-write response still carries the removed row; it must not
    // restore it.
    await settle(600);
    expect(document.body.innerText).not.toContain("github");
    expect(document.body.innerText).toContain("The CLI reported no stored secrets.");
  }, 90_000);

  it("reports a saved secret whose re-read failed without claiming the write failed", async () => {
    const mock = installTauri();
    let secrets = githubList("****1111");
    let reads = 0;
    mock.handle("list_secrets", () => {
      reads += 1;
      if (reads === 2) throw new Error("sbx secret ls timed out");
      return structuredClone(secrets);
    });
    mock.handle("set_secret", () => {
      secrets = githubList("****2222");
      return "Stored";
    });
    mounted = mountApp(<Secrets />, mock);

    await waitFor(() => document.body.innerText.includes("****1111"));
    await click(button("Set value"), "Set value");
    await typeValue("ghp_new");
    await click(button("Set secret"), "Set secret");

    await waitFor(() =>
      document.body.innerText.includes("Saved, but the updated list could not be read."),
    );
    // The dialog closes on a successful write; only the refreshed list is
    // missing, so the stored preview stays at its pre-write value.
    expect(document.body.innerText).not.toContain("Set ghp_new");
    expect(document.body.innerText).toContain("****1111");
    expect(document.body.innerText).not.toContain("****2222");
    expect(document.body.innerText).toContain("sbx secret ls timed out");
    expect(reads).toBe(2);

    await click(button("Refresh"), "Refresh");
    await waitFor(() => document.body.innerText.includes("****2222"));
    expect(document.body.innerText).not.toContain("Saved, but the updated list could not be read.");
  }, 90_000);
});
