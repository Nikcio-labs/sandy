import { describe, expect, it, afterEach, beforeAll } from "vite-plus/test";
import { shareInFlight, ReadTimeoutError } from "../domain/inFlight";
import { SandboxList } from "../features/dashboard/components/SandboxList";
import { installTauri, mountApp, type Mounted } from "./mount";
import type { TauriMock } from "./tauri-mock";

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(() => {
  tauri = installTauri();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

describe("read timeout and deduplication", () => {
  it("evicts a timed-out read from shareInFlight so retries succeed cleanly", async () => {
    let calls = 0;
    const read = shareInFlight(
      () => {
        calls += 1;
        if (calls === 1) {
          return new Promise<string>(() => {});
        }
        return Promise.resolve("recovered");
      },
      { timeoutMs: 25, timeoutMessage: "Read timed out." },
    );

    const first = read();
    const joined = read();
    expect(joined).toBe(first);

    let caught: unknown;
    try {
      await first;
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ReadTimeoutError);
    // Banners render String(error); it must not expose the Error subclass name.
    expect(String(caught)).toBe("Read timed out.");

    await expect(read()).resolves.toBe("recovered");
    expect(calls).toBe(2);
  });

  it("preserves string IPC rejections without wrapping in Error", async () => {
    const read = shareInFlight(() => Promise.reject("daemon unavailable"), { timeoutMs: 100 });
    let caught: unknown;
    try {
      await read();
    } catch (error) {
      caught = error;
    }
    expect(caught).toBe("daemon unavailable");
    expect(String(caught)).toBe("daemon unavailable");
  });

  it("clears SandboxList aria-busy when blocked or when sbx is not installed", () => {
    const baseProps = {
      sandboxes: null,
      visible: [],
      refreshing: false,
      selected: null,
      pending: new Map(),
      search: "",
      onSearch: () => {},
      filter: "all" as const,
      onFilter: () => {},
      onRefresh: () => {},
      onSelect: () => {},
      onOpen: () => {},
      onCreate: () => {},
    };

    mounted = mountApp(<SandboxList {...baseProps} installed blocked />, tauri);
    expect(document.querySelector("section")?.getAttribute("aria-busy")).toBe("false");
    mounted.unmount();

    mounted = mountApp(<SandboxList {...baseProps} installed={false} />, tauri);
    expect(document.querySelector("section")?.getAttribute("aria-busy")).toBe("false");
    mounted.unmount();

    mounted = mountApp(<SandboxList {...baseProps} installed />, tauri);
    expect(document.querySelector("section")?.getAttribute("aria-busy")).toBe("true");
  });
});
