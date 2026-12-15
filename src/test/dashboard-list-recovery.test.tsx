/**
 * A failed list read leaves a status strip whose retry is the only working
 * control. The five-second poll must pause while that failure stands, or the
 * next tick starts a read that disables the retry again.
 */

import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import { sandboxRows } from "./fixtures";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";

let mounted: Mounted | null = null;

beforeAll(async () => {
  await desktopViewport();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  vi.useRealTimers();
});

const flush = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
};

const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    (candidate.getAttribute("aria-label") ?? candidate.textContent ?? "").includes(label),
  );

const strip = () => document.querySelector<HTMLElement>(".status-strip");

describe("dashboard list failure", () => {
  it("pauses the poll while the status strip shows and resumes after a successful retry", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    let reads = 0;
    mock.handle("sandboxes", () => {
      reads += 1;
      // The first load renders; the first poll fails.
      if (reads === 2) throw new Error("the sandbox daemon is not reachable");
      return sandboxRows;
    });
    mounted = mountApp(<App />, mock);
    await flush();
    expect(reads, "the initial load runs once").toBe(1);
    expect(strip()).toBeNull();

    await advance(5_000);
    expect(reads, "the poll attempts a read").toBe(2);
    expect(strip()?.textContent).toContain("Couldn’t refresh your sandboxes.");
    expect(strip()?.textContent).toContain("the sandbox daemon is not reachable");
    // A rejected IPC read is an Error; the strip shows its message, not the
    // class name a local read guard would add.
    expect(strip()?.textContent).not.toContain("ReadTimeoutError");
    expect(button("Try again")?.disabled, "Try again is reachable").toBe(false);

    // Three poll intervals with the failure standing: the strip owns the next
    // read, so nothing starts behind it.
    await advance(15_000);
    expect(reads, "the poll is paused while the last read failed").toBe(2);
    expect(button("Try again")?.disabled).toBe(false);

    await act(async () => {
      button("Try again")?.click();
    });
    await flush();
    expect(reads, "the status-strip retry issues a new read").toBe(3);
    expect(strip()).toBeNull();
    expect(document.body.innerText).toContain("experiments");
    expect(document.body.innerText).toContain("web");

    // Recovery revives the automatic poll.
    await advance(5_000);
    expect(reads, "polling resumes after a successful read").toBe(4);
    await advance(5_000);
    expect(reads).toBe(5);
  }, 90_000);

  it("recovers a failed first load through the status strip", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    let reads = 0;
    mock.handle("sandboxes", () => {
      reads += 1;
      if (reads === 1) throw new Error("the sandbox daemon is not reachable");
      return sandboxRows;
    });
    mounted = mountApp(<App />, mock);
    await flush();
    expect(strip()?.textContent).toContain("the sandbox daemon is not reachable");
    expect(document.querySelector(".skeleton"), "no skeleton over the error").toBeNull();
    expect(document.body.innerText).toContain("Unable to load sandboxes");

    await advance(15_000);
    expect(reads, "a failed first load is not retried behind the strip").toBe(1);
    expect(button("Try again")?.disabled).toBe(false);

    await act(async () => {
      button("Try again")?.click();
    });
    await flush();
    expect(reads, "Try again reads again").toBe(2);
    expect(strip()).toBeNull();
    expect(document.body.innerText).toContain("web");
    expect(document.body.innerText).not.toContain("Unable to load sandboxes");
  }, 90_000);
});
