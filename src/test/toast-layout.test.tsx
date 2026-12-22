/** Action toasts must stay inside the bottom-right toast region at the 600px minimum width, wrapping long unbroken sandbox names and CLI error tokens instead of widening the card offscreen. */

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import { page } from "vite-plus/test/browser";
import App from "../App";
import type { SandboxInfoDto } from "../domain/ipc/sandbox";
import { installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;

beforeAll(async () => {
  await page.viewport(600, 480);
});

afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const sandbox = (name: string): SandboxInfoDto => ({
  name,
  state: "running",
  agent: "claude",
  workspaces: ["/home/user/projects/web"],
});

const findButton = (root: ParentNode, label: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => (button.getAttribute("aria-label") ?? button.textContent ?? "").trim() === label,
  );

const stopButton = () => {
  const inspector = document.querySelector(".inspector");
  return inspector ? findButton(inspector, "Stop") : undefined;
};

const triggerStop = async (row: SandboxInfoDto, result: string | Error) => {
  const mock = installTauri();
  mock.handle("sandboxes", () => [row]);
  mock.handle("stop_sandbox", () => {
    if (result instanceof Error) throw result;
    return result;
  });
  mounted = mountApp(<App />, mock);

  await waitFor(() => document.querySelector(".rowselect") !== null);
  await act(async () => {
    document.querySelector<HTMLButtonElement>(".rowselect")!.click();
    await settle(50);
  });
  await waitFor(() => stopButton() !== undefined && !stopButton()!.disabled);
  await act(async () => {
    stopButton()!.click();
    await settle(50);
  });
  await waitFor(() => document.querySelector(".toast") !== null);
  await waitFor(() => !document.querySelector(".toast")!.classList.contains("leaving"));
};

const toastGeometry = () => {
  const toasts = document.querySelector<HTMLElement>(".toasts")!;
  const toast = document.querySelector<HTMLElement>(".toast")!;
  const span = toast.querySelector<HTMLElement>("span")!;
  const dismiss = toast.querySelector<HTMLButtonElement>('button[aria-label="Dismiss notification"]')!;
  const box = (element: Element) => element.getBoundingClientRect();
  return {
    toasts: box(toasts),
    toast: box(toast),
    span: box(span),
    spanScrollWidth: span.scrollWidth,
    spanClientWidth: span.clientWidth,
    dismiss: box(dismiss),
    dismissElement: dismiss,
  };
};

const expectContainedToast = () => {
  const geometry = toastGeometry();
  expect(geometry.toast.left, "toast stays on screen at the left edge").toBeGreaterThanOrEqual(0);
  expect(geometry.toast.right, "toast stays on screen at the right edge").toBeLessThanOrEqual(600);
  expect(geometry.toast.width, "toast stays within its region").toBeLessThanOrEqual(380.5);
  expect(geometry.toast.left).toBeGreaterThanOrEqual(geometry.toasts.left - 0.5);
  expect(geometry.toast.right).toBeLessThanOrEqual(geometry.toasts.right + 0.5);
  expect(geometry.span.left, "toast text starts inside the card").toBeGreaterThanOrEqual(
    geometry.toast.left,
  );
  expect(geometry.span.right, "toast text ends inside the card").toBeLessThanOrEqual(
    geometry.toast.right,
  );
  expect(
    geometry.spanScrollWidth,
    "wrapped text does not overflow horizontally",
  ).toBeLessThanOrEqual(geometry.spanClientWidth + 1);
  expect(geometry.dismiss.width, "dismiss control has a clickable size").toBeGreaterThan(0);
  expect(geometry.dismiss.left).toBeGreaterThanOrEqual(geometry.toast.left);
  expect(geometry.dismiss.right).toBeLessThanOrEqual(geometry.toast.right);
  expect(geometry.dismiss.top).toBeGreaterThanOrEqual(geometry.toast.top);
  expect(geometry.dismiss.bottom).toBeLessThanOrEqual(geometry.toast.bottom);
  return geometry;
};

const expectDismissRemovesToast = async (dismiss: HTMLButtonElement) => {
  await act(async () => {
    dismiss.click();
    await settle(200);
  });
  await waitFor(() => document.querySelector(".toast") === null);
};

describe("toast layout at 600px", () => {
  it("wraps a 128-character unbroken sandbox name inside the toast region", async () => {
    const name = `sandbox_${"a".repeat(120)}`;
    await triggerStop(sandbox(name), "Stopped");
    expect(document.querySelector(".toast")!.textContent).toContain(name);
    const { dismissElement } = expectContainedToast();
    await expectDismissRemovesToast(dismissElement);
  }, 90_000);

  it("wraps a long unbroken CLI error token inside the toast region", async () => {
    const token = `C:\\Users\\${"b".repeat(100)}\\daemon.sock`;
    await triggerStop(sandbox("web"), new Error(`the daemon refused to stop ${token}`));
    const geometry = toastGeometry();
    expect(document.querySelector(".toast")!.textContent).toContain(token);
    expectContainedToast();
    await expectDismissRemovesToast(geometry.dismissElement);
  }, 90_000);

  it("keeps a normal short toast compact and dismissible", async () => {
    await triggerStop(sandbox("web"), "Stopped");
    expect(document.querySelector(".toast")!.textContent).toContain("Stopped web.");
    const geometry = expectContainedToast();
    expect(geometry.toast.width, "short toast shrink-wraps").toBeLessThan(380);
    expect(geometry.toast.height, "short toast stays on one line").toBeLessThan(60);
    await expectDismissRemovesToast(geometry.dismissElement);
  }, 90_000);
});
