import { describe, expect, it, beforeAll, afterEach } from "vite-plus/test";
import { act } from "react";
import { SetupWindow } from "../features/setup";
import type { SetupStatusDto } from "../domain/ipc/sandbox";
import {
  setupCliMissingResponse,
  setupLoginPendingResponse,
} from "./fixtures";
import { installTauri, mountApp, type Mounted } from "./mount";
import type { TauriMock } from "./tauri-mock";
import { settle, waitFor } from "./wait";

let tauri: TauriMock;
let mounted: Mounted | null = null;

beforeAll(() => {
  tauri = installTauri();
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  document.body.replaceChildren();
});

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) => {
    const aria = candidate.getAttribute("aria-label");
    return aria === label || candidate.textContent?.trim() === label;
  });

const click = async (label: string) => {
  const target = button(label);
  expect(target, `button "${label}"`).toBeDefined();
  await act(async () => {
    target!.click();
  });
};

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function mountLogin(overrides: {
  status?: () => SetupStatusDto;
  login: (args: Record<string, unknown>) => unknown;
}) {
  let checks = 0;
  tauri.handle("check_setup", () => {
    checks += 1;
    return structuredClone((overrides.status ?? (() => setupLoginPendingResponse))());
  });
  tauri.handle("close_splash", () => {});
  tauri.handle("reveal_main", () => {});
  tauri.handle("plugin:event|emit", () => {});
  tauri.handle("setup_ssh", () => "");
  tauri.handle("login", overrides.login);
  mounted = mountApp(<SetupWindow />, tauri);
  await waitFor(() => document.querySelector(".setupwindow") !== null);
  await waitFor(() => document.body.textContent?.includes("Sign in to Docker") === true);
  return { checks: () => checks };
}

describe("setup wizard pending login", () => {
  it("keeps navigation, defer and leave controls usable while sign-in is pending", async () => {
    const login = deferred<string>();
    let loginCalls = 0;
    const { checks } = await mountLogin({
      login: () => {
        loginCalls += 1;
        return login.promise;
      },
    });

    await act(async () => {
      const signIn = button("Sign in")!;
      signIn.click();
      signIn.click();
    });
    await settle();
    expect(loginCalls, "a second click while pending must not start another login").toBe(1);
    expect(button("Sign in")?.disabled).toBe(true);
    expect(document.querySelector(".step-card")?.getAttribute("aria-busy")).toBe("true");
    expect(document.querySelector(".spinner")).not.toBeNull();

    for (const label of [
      "Step 1: Install sbx",
      "Step 2: Sign in",
      "Back",
      "Decide later",
      "Set up later",
    ]) {
      expect(button(label)?.disabled, `${label} stays usable while sign-in is pending`).toBe(false);
    }

    await click("Back");
    await waitFor(() => document.body.textContent?.includes("Install the sbx CLI") === true);
    expect(document.querySelector(".step-card")?.getAttribute("aria-busy")).toBe("false");

    await click("Step 2: Sign in");
    await waitFor(() => document.body.textContent?.includes("Sign in to Docker") === true);
    expect(button("Sign in")?.disabled).toBe(false);

    await act(async () => {
      login.resolve("Signed in");
    });
    await settle();
    expect(checks()).toBe(1);
  });

  it("ignores a late rejection after navigating away from pending sign-in", async () => {
    const login = deferred<string>();
    await mountLogin({ login: () => login.promise });

    await click("Sign in");
    await waitFor(() => document.querySelector(".step-card")?.getAttribute("aria-busy") === "true");
    await click("Back");
    await waitFor(() => document.body.textContent?.includes("Install the sbx CLI") === true);

    await act(async () => {
      login.reject(new Error("OAuth window closed"));
    });
    await settle();
    expect(document.body.textContent).not.toContain("Something didn’t go through");
    expect(document.querySelector(".step-output")).toBeNull();
    expect(button("Continue")?.disabled).toBe(false);
    expect(button("Set up later")?.disabled).toBe(false);
  });

  it("lets Decide later defer a pending sign-in and ignores its late success", async () => {
    const login = deferred<string>();
    let sshCalls = 0;
    const { checks } = await mountLogin({ login: () => login.promise });
    tauri.handle("setup_ssh", () => {
      sshCalls += 1;
      return "";
    });

    await click("Sign in");
    await waitFor(() => document.querySelector(".step-card")?.getAttribute("aria-busy") === "true");
    await click("Decide later");
    await waitFor(() => document.body.textContent?.includes("1 step left for later") === true);

    await act(async () => {
      login.resolve("Signed in");
    });
    await settle();
    expect(document.body.textContent).toContain("1 step left for later");
    expect(document.body.textContent).not.toContain("You’re all set");
    expect(sshCalls).toBe(0);
    expect(checks()).toBe(1);
  });

  it("lets Set up later leave a pending sign-in and ignores its late rejection", async () => {
    const login = deferred<string>();
    let revealCalls = 0;
    const { checks } = await mountLogin({ login: () => login.promise });
    tauri.handle("reveal_main", () => {
      revealCalls += 1;
    });

    await click("Sign in");
    await waitFor(() => document.querySelector(".step-card")?.getAttribute("aria-busy") === "true");
    await click("Set up later");
    await waitFor(() => document.querySelector(".setupwindow") === null);
    expect(revealCalls).toBe(1);

    await act(async () => {
      login.reject(new Error("OAuth timed out"));
    });
    await settle();
    expect(checks()).toBe(1);
    expect(document.querySelector(".setupwindow")).toBeNull();
  });
});

describe("setup wizard normal flows", () => {
  it("signs in, sets up SSH and finishes setup", async () => {
    const status = { signedIn: false };
    let sshCalls = 0;
    let checkCalls = 0;
    tauri.handle("check_setup", () => {
      checkCalls += 1;
      return structuredClone({
        ...setupLoginPendingResponse,
        signed_in: status.signedIn,
      });
    });
    tauri.handle("close_splash", () => {});
    tauri.handle("plugin:event|emit", () => {});
    let revealCalls = 0;
    tauri.handle("reveal_main", () => {
      revealCalls += 1;
    });
    tauri.handle("login", () => {
      status.signedIn = true;
      return "Signed in";
    });
    tauri.handle("setup_ssh", () => {
      sshCalls += 1;
      return "";
    });

    mounted = mountApp(<SetupWindow />, tauri);
    await waitFor(() => document.body.textContent?.includes("Sign in to Docker") === true);
    await click("Sign in");
    await waitFor(() => document.body.textContent?.includes("Done — you’re good to go.") === true);
    expect(sshCalls).toBe(1);
    expect(checkCalls).toBe(2);

    await click("Finish setup");
    await waitFor(() => document.body.textContent?.includes("You’re all set") === true);
    await click("Start using Sandy");
    await waitFor(() => document.querySelector(".setupwindow") === null);
    expect(revealCalls).toBe(1);
  });

  it("shows a login failure with a retry that can still succeed", async () => {
    let attempts = 0;
    tauri.handle("check_setup", () => structuredClone(setupLoginPendingResponse));
    tauri.handle("close_splash", () => {});
    tauri.handle("reveal_main", () => {});
    tauri.handle("plugin:event|emit", () => {});
    tauri.handle("setup_ssh", () => "");
    tauri.handle("login", () => {
      attempts += 1;
      if (attempts === 1) throw new Error("OAuth window closed");
      return "Signed in";
    });

    mounted = mountApp(<SetupWindow />, tauri);
    await waitFor(() => document.body.textContent?.includes("Sign in to Docker") === true);
    await click("Sign in");
    await waitFor(() => document.body.textContent?.includes("Something didn’t go through") === true);
    expect(document.body.textContent).toContain("OAuth window closed");
    expect(button("Try again")?.disabled).toBe(false);
    expect(button("Set up later")?.disabled).toBe(false);

    await click("Try again");
    await waitFor(() => document.body.textContent?.includes("Done — you’re good to go.") === true);
    expect(attempts).toBe(2);
  });

  it("still opens the installer and advances after Check install", async () => {
    let installed = false;
    tauri.handle("check_setup", () => {
      return structuredClone({
        ...setupCliMissingResponse,
        sbx_installed: installed,
      });
    });
    tauri.handle("close_splash", () => {});
    tauri.handle("reveal_main", () => {});
    tauri.handle("plugin:event|emit", () => {});
    tauri.handle("setup_ssh", () => "");
    tauri.handle("login", () => "Signed in");
    let installerCalls = 0;
    tauri.handle("open_installer_terminal", () => {
      installerCalls += 1;
      installed = true;
    });

    mounted = mountApp(<SetupWindow />, tauri);
    await waitFor(() => document.body.textContent?.includes("Install the sbx CLI") === true);
    await click("Install sbx");
    await waitFor(() => button("Reopen install") !== undefined);
    expect(installerCalls).toBe(1);

    await click("Check install");
    await waitFor(() => button("Continue") !== undefined);
    await click("Continue");
    await waitFor(() => document.body.textContent?.includes("Sign in to Docker") === true);
  });
});
