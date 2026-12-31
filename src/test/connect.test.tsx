/** Connect dialog connection-info lifecycle: Terminal details start collapsed, a read failure expands them, and retrying keeps the panel open with loading, result/error, and focus inside the dialog. */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import type { ConnectionInfoDto } from "../domain/ipc/sandbox";
import { connectionInfoResponse } from "./fixtures";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { waitFor } from "./wait";

let mounted: Mounted | null = null;

beforeAll(() => {
  void desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
};

const deferred = <T,>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((next, fail) => {
    resolve = next;
    reject = fail;
  });
  return { promise, resolve, reject };
};

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (candidate) =>
      (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").trim() === label,
  );

const dialog = () => document.querySelector<HTMLDialogElement>("dialog[open]");
const details = () => dialog()?.querySelector<HTMLDetailsElement>("details.ssh-info") ?? null;
const summary = () => details()?.querySelector<HTMLElement>("summary") ?? null;
const loading = () => dialog()?.querySelector<HTMLElement>(".connection-loading") ?? null;
const errorBanner = () => dialog()?.querySelector<HTMLElement>(".connection-server .banner.error");
const commandText = () =>
  dialog()?.querySelector<HTMLElement>(".connection-server .command code")?.textContent ?? null;
const command = () => dialog()?.querySelector<HTMLElement>(".connection-server .command code");

const openConnect = async () => {
  await waitFor(() => button("Open web") !== undefined);
  await act(async () => {
    button("Open web")!.click();
  });
  await waitFor(() => dialog() !== null);
};

const click = async (target: HTMLElement) => {
  await act(async () => {
    target.click();
  });
};

const mountConnect = async (onInfo: () => Promise<ConnectionInfoDto> | ConnectionInfoDto) => {
  const mock = installTauri();
  mock.handle("connection_info", onInfo);
  mounted = mountApp(<App />, mock);
  await openConnect();
  return mock;
};

describe("connect dialog connection info", () => {
  it("starts collapsed for Terminal, opens on a failure, and keeps loading, command, and focus through a successful retry", async () => {
    const retry = deferred<ConnectionInfoDto>();
    let reads = 0;
    await mountConnect(() => {
      reads += 1;
      if (reads === 1) throw new Error("ssh config unavailable");
      return retry.promise;
    });

    await waitFor(() => dialog()!.innerText.includes("Couldn’t read SSH connection information."));
    expect(details()?.open).toBe(true);
    expect(errorBanner()?.textContent).toContain("ssh config unavailable");

    await act(async () => {
      const again = button("Try again")!;
      again.focus();
      expect(document.activeElement).toBe(again);
      again.click();
    });
    await waitFor(() => loading() !== null);
    expect(details()?.open).toBe(true);
    expect(loading()?.checkVisibility()).toBe(true);
    expect(dialog()!.innerText).toContain("Reading connection information…");
    expect(document.activeElement).toBe(summary());
    expect(dialog()!.contains(document.activeElement)).toBe(true);
    expect(reads).toBeGreaterThanOrEqual(2);

    await act(async () => {
      retry.resolve(connectionInfoResponse("web"));
    });
    await waitFor(() => commandText() === "ssh web.sbx");
    expect(details()?.open).toBe(true);
    expect(command()?.checkVisibility()).toBe(true);
    expect(dialog()!.innerText).toContain("ssh web.sbx");
    expect(loading()).toBeNull();
    expect(document.activeElement).toBe(summary());
    expect(document.activeElement).not.toBe(document.body);
    expect(dialog()!.contains(document.activeElement)).toBe(true);
  }, 30_000);

  it("keeps the details panel open and focused when a retry fails again", async () => {
    const retry = deferred<ConnectionInfoDto>();
    let reads = 0;
    await mountConnect(() => {
      reads += 1;
      if (reads === 1) throw new Error("ssh config unavailable");
      return retry.promise;
    });
    await waitFor(() => errorBanner() !== null);

    await act(async () => {
      const again = button("Try again")!;
      again.focus();
      again.click();
    });
    await waitFor(() => loading() !== null);
    expect(details()?.open).toBe(true);
    expect(loading()?.checkVisibility()).toBe(true);
    expect(document.activeElement).toBe(summary());

    await act(async () => {
      retry.reject(new Error("ssh config still unavailable"));
    });
    await waitFor(() => errorBanner()?.textContent?.includes("ssh config still unavailable") ?? false);
    expect(details()?.open).toBe(true);
    expect(errorBanner()?.checkVisibility()).toBe(true);
    expect(button("Try again")).toBeDefined();
    expect(dialog()!.innerText).toContain("ssh config still unavailable");
    expect(document.activeElement).toBe(summary());
    expect(dialog()!.contains(document.activeElement)).toBe(true);
  }, 30_000);

  it("keeps the initial Terminal load collapsed, allows manual toggling, and resets details per method", async () => {
    const initial = deferred<ConnectionInfoDto>();
    await mountConnect(() => initial.promise);

    expect(details()?.open).toBe(false);
    expect(loading()?.checkVisibility()).toBe(false);
    expect(dialog()!.innerText).not.toContain("Reading connection information…");
    expect(document.activeElement).toBe(button("Open Terminal"));

    await act(async () => {
      initial.resolve(connectionInfoResponse("web"));
    });
    await waitFor(() => commandText() === "ssh web.sbx");
    expect(details()?.open).toBe(false);
    expect(command()?.checkVisibility()).toBe(false);

    await click(summary()!);
    await waitFor(() => details()?.open === true);
    expect(command()?.checkVisibility()).toBe(true);

    await click(summary()!);
    await waitFor(() => details()?.open === false);
    expect(command()?.checkVisibility()).toBe(false);

    await click(button("VS Code")!);
    await waitFor(() => details()?.open === true);
    expect(dialog()?.textContent).toContain("Connect with VS Code");
    expect(command()?.checkVisibility()).toBe(true);

    await click(summary()!);
    await waitFor(() => details()?.open === false);

    await click(button("OpenCode Desktop")!);
    await waitFor(() => details()?.open === true);
    expect(dialog()?.textContent).toContain("Connect with OpenCode Desktop");

    await click(button("Terminal")!);
    await waitFor(() => details()?.open === false);
    expect(dialog()?.textContent).not.toContain("Connect with VS Code");
  }, 30_000);

  it("expands on a read failure even when returned to Terminal from another method", async () => {
    let reads = 0;
    await mountConnect(() => {
      reads += 1;
      if (reads === 1) throw new Error("ssh config unavailable");
      return connectionInfoResponse("web");
    });
    await waitFor(() => details()?.open === true);
    expect(errorBanner()).not.toBeNull();

    await click(button("VS Code")!);
    await waitFor(() => details()?.open === true);
    await click(button("Terminal")!);
    await waitFor(() => details()?.open === true);
    expect(errorBanner()?.textContent).toContain("ssh config unavailable");
  }, 30_000);
});
