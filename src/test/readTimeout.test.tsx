/**
 * Read-path failure coverage: the backend stops a wedged `sbx` read and
 * rejects the invoke, so a surface must show the failure and leave a retry.
 * The shared-read deadline is the second line of defence that stops a lost
 * invoke from poisoning the deduplicated cache for the rest of the session.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import App from "../App";
import { READ_TIMEOUT_MS, ReadTimeoutError } from "../domain/inFlight";
import { listSandboxes } from "../domain/sandbox";
import { getProviders } from "../domain/catalog";
import { listMcpServers } from "../domain/mcp";
import { providersResponse, sandboxRows } from "./fixtures";
import { installTauri, mountApp, type Mounted } from "./mount";

let mounted: Mounted | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  vi.useRealTimers();
});

const flush = async (turns = 4) => {
  await act(async () => {
    for (let turn = 0; turn < turns; turn += 1) await Promise.resolve();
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

const pending = () => new Promise<never>(() => {});

/** Count every handler replacement's calls, so a retry is visible after a swap. */
const counted = (counter: { calls: number }, reply: () => unknown) => () => {
  counter.calls += 1;
  return reply();
};

/** What the backend rejects with once it stops a read that outlived its deadline. */
const READ_STOPPED =
  "sbx ls --json failed: no answer within 45s, so sbx was stopped";

describe("shared read deadline", () => {
  it("bounds a read, settles every caller and re-reads afterwards", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    const counter = { calls: 0 };
    mock.handle("sandboxes", counted(counter, pending));

    const callers = [
      listSandboxes().catch((error: unknown) => error),
      listSandboxes().catch((error: unknown) => error),
      listSandboxes().catch((error: unknown) => error),
    ];
    await flush();
    expect(counter.calls, "overlapping callers share one read").toBe(1);

    await advance(READ_TIMEOUT_MS + 1);
    for (const failure of await Promise.all(callers)) {
      expect(failure).toBeInstanceOf(ReadTimeoutError);
      expect(String(failure)).toContain("did not answer");
    }
    expect(counter.calls, "one deadline settles every shared caller").toBe(1);

    mock.handle("sandboxes", counted(counter, () => sandboxRows));
    await expect(listSandboxes()).resolves.toHaveLength(sandboxRows.length);
    expect(counter.calls, "the retry must issue a new read").toBe(2);
  });

  it("bounds every deduplicated read, not just the sandbox list", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    mock.handle("get_providers", pending);
    mock.handle("mcp_servers", pending);

    const providers = getProviders().catch((error: unknown) => error);
    const servers = listMcpServers().catch((error: unknown) => error);
    await flush();
    await advance(READ_TIMEOUT_MS + 1);

    expect(await providers).toBeInstanceOf(ReadTimeoutError);
    expect(await servers).toBeInstanceOf(ReadTimeoutError);

    mock.handle("get_providers", () => providersResponse);
    await expect(getProviders()).resolves.toHaveLength(providersResponse.length);
  });
});

describe("surface recovery after a stopped read", () => {
  it("reveals the main window with the setup error and retries the check", async () => {
    const mock = installTauri();
    const counter = { calls: 0 };
    mock.handle("check_setup", counted(counter, () => Promise.reject(READ_STOPPED)));

    mounted = mountApp(<App />, mock);
    await flush(6);

    expect(document.body.textContent).not.toContain("Getting Sandy ready…");
    expect(document.body.textContent).toContain("We couldn’t check your setup.");
    expect(document.body.textContent).toContain("no answer within 45s");
    expect(counter.calls).toBe(1);

    mock.handle("check_setup", counted(counter, () => Promise.reject(READ_STOPPED)));
    await act(async () => {
      button("Try again")?.click();
    });
    await flush(6);

    expect(counter.calls, "the retry must issue a new setup check").toBe(2);
  });

  it("reports a failed sandbox read, stops being busy, and recovers on retry", async () => {
    vi.useFakeTimers();
    const mock = installTauri();
    const counter = { calls: 0 };
    mock.handle("sandboxes", counted(counter, () => Promise.reject(READ_STOPPED)));

    mounted = mountApp(<App />, mock);
    await flush(6);

    expect(counter.calls).toBe(1);
    expect(document.body.textContent).toContain("Couldn’t refresh your sandboxes.");
    expect(document.body.textContent).toContain("no answer within 45s");
    expect(
      document.querySelector('section[aria-label="Local sandboxes"]')?.getAttribute("aria-busy"),
      "a failed first load is not still loading",
    ).toBe("false");

    // The five-second poll is the retry while the CLI is wedged: no user
    // action is needed for the list to recover once the CLI answers again.
    await advance(5_001);
    await flush(6);
    expect(counter.calls, "the next poll retries the read").toBe(2);

    mock.handle("sandboxes", counted(counter, () => sandboxRows));
    await act(async () => {
      button("Try again")?.click();
    });
    await flush(6);

    expect(counter.calls, "the manual retry issues a new read").toBe(3);
    expect(document.body.textContent).not.toContain("Couldn’t refresh your sandboxes.");
    expect(document.body.textContent).toContain(sandboxRows[0].name);
  });
});
