/** Interactive checks for the Create wizard's Review step: live template name validation, default mountless workspaces with optional main + additional workspace mounts, and the right-hand slide-over Advanced options sidebar. */

import { afterAll, describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { act } from "react";
import App from "../App";
import type { SaveTemplateRequestDto } from "../domain/ipc/templates";
import { workflowHandlers } from "./mode/workflows";
import { sandboxHandlers } from "./mode/sandboxes";
import { desktopViewport, installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

const mounted: Mounted[] = [];
afterAll(() => {
  for (const instance of mounted) instance.unmount();
});

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

const findButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    accessibleName(candidate).includes(label),
  );

const clickButton = async (label: string) => {
  const button = findButton(label);
  expect(button, `no button labelled ${label}`).toBeDefined();
  await act(async () => {
    button!.click();
    await settle();
  });
};

const setInputValue = async (input: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
  });
};

async function openReviewStep() {
  await desktopViewport();
  const mock = installTauri();
  workflowHandlers(mock, sandboxHandlers(mock, "ready"));
  const view = mountApp(<App />, mock);
  mounted.push(view);

  await waitFor(() => document.querySelector(".rail button") !== null);
  await clickButton("Create sandbox");
  await waitFor(() => document.querySelector(".provider-list") !== null);
  await clickButton("Next");
  await waitFor(() => document.querySelector('.option input[type="radio"]') !== null);

  const shell = [...document.querySelectorAll<HTMLElement>("label.option")].find((candidate) =>
    candidate.querySelector(".option-title")?.textContent?.includes("shell"),
  );
  await act(async () => {
    shell!.querySelector<HTMLInputElement>('input[type="radio"]')!.click();
    await settle();
  });
  await clickButton("Choose tools");
  await waitFor(() => document.querySelector(".tools-step") !== null);
  await clickButton("Choose MCP servers");
  await waitFor(() => document.querySelector(".mcp-step") !== null);
  await clickButton("Review template");
  await waitFor(() => document.querySelector(".review-step") !== null);
  return mock;
}

describe("Create wizard review step", () => {
  it("validates template names live and defaults to no host workspace", async () => {
    await openReviewStep();

    expect(document.querySelector(".panehead .pane-title")?.textContent).toBe("Review template");
    expect(document.querySelector(".workspace-empty-card")?.textContent).toContain(
      "No host workspace",
    );
    expect(document.querySelector(".review-advanced-drawer")).toBeNull();

    const nameInput = document.querySelector<HTMLInputElement>('input[placeholder="Template name"]')!;
    const saveButton = findButton("Save template")!;
    expect(saveButton.disabled).toBe(true);

    // Typing a space immediately triggers live validation and keeps Save disabled.
    await setInputValue(nameInput, "my app");
    expect(nameInput.getAttribute("aria-invalid")).toBe("true");
    expect(document.querySelector(".review-field-error")?.textContent).toMatch(/Spaces/);
    expect(saveButton.disabled).toBe(true);

    // Underscores are valid: the live rules match the backend environment name.
    await setInputValue(nameInput, "my_app");
    expect(nameInput.getAttribute("aria-invalid")).toBeNull();
    expect(document.querySelector(".review-field-error")).toBeNull();
    expect(saveButton.disabled).toBe(false);

    // A valid template name clears the error and enables saving without adding a workspace.
    await setInputValue(nameInput, "web-app");
    expect(nameInput.getAttribute("aria-invalid")).toBeNull();
    expect(document.querySelector(".review-field-error")).toBeNull();
    expect(saveButton.disabled).toBe(false);
  }, 90_000);

  it("supports main workspace, additional workspaces, and the right-hand Advanced sidebar", async () => {
    const mock = await openReviewStep();
    let capturedRequest: SaveTemplateRequestDto | null = null;
    const defaultSave = mock.handlers.get("save_template")!;
    mock.handle("save_template", (args) => {
      capturedRequest = args.request as SaveTemplateRequestDto;
      return defaultSave(args);
    });

    const nameInput = document.querySelector<HTMLInputElement>('input[placeholder="Template name"]')!;
    await setInputValue(nameInput, "multi-repo");

    // Add main workspace with Clone mode enabled and confirm its InfoTip is present.
    await clickButton("Add main workspace");
    const mainInput = document.querySelector<HTMLInputElement>(
      'input[placeholder="Absolute folder path"]',
    )!;
    await setInputValue(mainInput, "./relative");
    expect(mainInput.getAttribute("aria-invalid")).toBe("true");
    expect(findButton("Save template")!.disabled).toBe(true);

    await setInputValue(mainInput, "/home/user/projects/web");
    expect(mainInput.getAttribute("aria-invalid")).toBeNull();

    const cloneRow = document.querySelector(".workspace-clone-row")!;
    expect(cloneRow.querySelector('[role="img"]')?.getAttribute("aria-label")).toMatch(/Clone mode/i);
    const cloneToggle = [...document.querySelectorAll<HTMLLabelElement>("label.check")].find((el) =>
      el.textContent?.includes("Clone mode"),
    )!;
    await act(async () => {
      cloneToggle.querySelector("input")!.click();
      await settle();
    });

    // Add an additional read-only workspace with a custom container target.
    await clickButton("Add additional workspace");
    const pathInputs = [
      ...document.querySelectorAll<HTMLInputElement>('input[placeholder="Absolute folder path"]'),
    ];
    expect(pathInputs.length).toBe(2);
    await setInputValue(pathInputs[1], "/home/user/projects/shared-libs");

    const targetInput = document.querySelector<HTMLInputElement>(
      'input[placeholder*="Same as host path"]',
    )!;
    await setInputValue(targetInput, "relative/libs");
    expect(targetInput.getAttribute("aria-invalid")).toBe("true");
    expect(findButton("Save template")!.disabled).toBe(true);

    await setInputValue(targetInput, "/workspace/libs");
    expect(targetInput.getAttribute("aria-invalid")).toBeNull();

    const roToggle = [...document.querySelectorAll<HTMLLabelElement>("label.check")].find((el) =>
      el.textContent?.includes("Read-only"),
    )!;
    await act(async () => {
      roToggle.querySelector("input")!.click();
      await settle();
    });

    // Open the right-hand Advanced sidebar and verify save location, live YAML, and technical details.
    await clickButton("Advanced");
    await waitFor(() => document.querySelector(".review-advanced-drawer") !== null);
    const drawer = document.querySelector<HTMLElement>(".review-advanced-drawer")!;
    expect(drawer.getAttribute("role")).toBe("dialog");
    expect(drawer.getAttribute("aria-modal")).toBe("true");
    expect(drawer.contains(document.activeElement)).toBe(true);

    // Tabbing past either end of the drawer wraps instead of reaching the form hidden behind the backdrop.
    const focusables = [
      ...drawer.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((item) => item.offsetParent !== null);
    expect(focusables.length).toBeGreaterThan(1);
    focusables[focusables.length - 1].focus();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
      await settle();
    });
    expect(document.activeElement).toBe(focusables[0]);
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }),
      );
      await settle();
    });
    expect(document.activeElement).toBe(focusables[focusables.length - 1]);

    const preview = document.querySelector<HTMLElement>(
      'pre[aria-label="Environment YAML preview"]',
    )!;
    expect(preview).not.toBeNull();
    const yaml = preview.textContent ?? "";
    expect(yaml).toContain('path: "/home/user/projects/web"');
    expect(yaml).toContain("clone: true");
    expect(yaml).toContain("additionalWorkspaces:");
    expect(yaml).toContain('target: "/workspace/libs"');
    expect(yaml).toContain("readOnly: true");
    expect(preview.tabIndex).toBe(0);
    preview.focus();
    expect(document.activeElement).toBe(preview);

    const savePathInput = document.querySelector<HTMLInputElement>(
      'input[placeholder="Sandy’s default location"]',
    )!;
    await setInputValue(savePathInput, "/home/user/templates/multi-repo.yaml");

    // Escape closes the sidebar and returns focus to Advanced.
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await settle();
    });
    expect(document.querySelector(".review-advanced-drawer")).toBeNull();
    expect(document.activeElement?.textContent).toContain("Advanced");
    expect(document.querySelector(".review-advanced-dot")).not.toBeNull();

    // Save the template and confirm the full workspace payload reaches save_template.
    await clickButton("Save template");
    await waitFor(() => document.body.innerText.includes("Template saved"));
    expect(capturedRequest).not.toBeNull();
    expect(capturedRequest!.name).toBe("multi-repo");
    expect(capturedRequest!.workspace).toBe("/home/user/projects/web");
    expect(capturedRequest!.workspace_clone).toBe(true);
    expect(capturedRequest!.additional_workspaces).toEqual([
      {
        path: "/home/user/projects/shared-libs",
        target: "/workspace/libs",
        read_only: true,
      },
    ]);
    expect(capturedRequest!.save_path).toBe("/home/user/templates/multi-repo.yaml");
    const savedYaml = document.querySelector<HTMLElement>('pre[aria-label="Saved template YAML"]');
    expect(savedYaml).not.toBeNull();
    expect(savedYaml?.tabIndex).toBe(0);
    const savedYamlDetails = savedYaml?.closest("details");
    expect(savedYamlDetails).not.toBeNull();
    savedYamlDetails!.open = true;
    savedYaml?.focus();
    expect(document.activeElement).toBe(savedYaml);
  }, 90_000);

  it("surfaces a folder-picker error inside the open Advanced drawer and keeps focus in the modal", async () => {
    const mock = await openReviewStep();
    mock.handle("pick_template_path", () => {
      throw new Error("The file picker could not open on this system.");
    });

    await act(async () => {
      await page.viewport(600, 480);
      await settle();
    });

    await clickButton("Advanced");
    await waitFor(() => document.querySelector(".review-advanced-drawer") !== null);
    const drawer = document.querySelector<HTMLElement>(".review-advanced-drawer")!;

    await clickButton("Choose file…");
    await waitFor(() => drawer.querySelector(".banner.error") !== null);

    const banner = drawer.querySelector<HTMLElement>(".banner.error")!;
    expect(banner.textContent).toContain("The file picker could not open on this system.");
    expect(document.querySelectorAll(".banner.error").length).toBe(1);
    expect(document.querySelector(".wizard-stage > .banner.error")).toBeNull();

    // The banner must be painted above the drawer's opaque body and hit-testable at compact width.
    const rect = banner.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + 15);
    expect(hit).not.toBeNull();
    expect(hit === banner || banner.contains(hit!)).toBe(true);

    // Focus stays inside the aria-modal dialog instead of jumping to the stage behind it.
    expect(document.activeElement).not.toBeNull();
    expect(drawer.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.classList.contains("wizard-stage")).toBe(false);

    // The banner keeps a visible gap above the first section after its insertion shifts the drawer layout.
    const firstSection = drawer.querySelector<HTMLElement>(".review-advanced-section")!;
    const sectionRect = firstSection.getBoundingClientRect();
    expect(sectionRect.top - rect.bottom).toBeGreaterThanOrEqual(12);
    expect(drawer.querySelector<HTMLElement>(".review-advanced-body")?.scrollTop).toBe(0);

    // Closing the drawer keeps the persisted error readable in the wizard banner and restores focus to Advanced.
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await settle();
    });
    expect(document.querySelector(".review-advanced-drawer")).toBeNull();
    expect(document.querySelector<HTMLElement>(".wizard-stage > .banner.error")?.textContent).toContain(
      "The file picker could not open on this system.",
    );
    expect(document.activeElement?.textContent).toContain("Advanced");
  }, 90_000);

  it("shows the persisted stage error after closing Advanced when the stage was scrolled", async () => {
    const mock = await openReviewStep();
    mock.handle("pick_template_path", () => {
      throw new Error("The file picker could not open on this system.");
    });

    await act(async () => {
      await page.viewport(600, 480);
      await settle();
    });
    await clickButton("Add main workspace");
    await clickButton("Add additional workspace");
    await clickButton("Add additional workspace");

    const stage = document.querySelector<HTMLElement>(".wizard-stage")!;
    await act(async () => {
      stage.scrollTop = 470;
      stage.dispatchEvent(new Event("scroll", { bubbles: true }));
      await settle();
    });
    expect(stage.scrollTop).toBeGreaterThan(0);

    await clickButton("Advanced");
    await waitFor(() => document.querySelector(".review-advanced-drawer") !== null);
    const drawer = document.querySelector<HTMLElement>(".review-advanced-drawer")!;
    await clickButton("Choose file…");
    await waitFor(() => drawer.querySelector(".banner.error") !== null);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await settle();
    });

    expect(document.querySelector(".review-advanced-drawer")).toBeNull();
    expect(stage.scrollTop).toBe(0);
    const banner = document.querySelector<HTMLElement>(".wizard-stage > .banner.error")!;
    expect(banner.textContent).toContain("The file picker could not open on this system.");
    expect(document.activeElement?.textContent).toContain("Advanced");

    const bannerRect = banner.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    expect(bannerRect.top).toBeGreaterThanOrEqual(stageRect.top);
    expect(bannerRect.bottom).toBeLessThanOrEqual(stageRect.bottom);
    const hit = document.elementFromPoint(bannerRect.left + 20, bannerRect.top + 15);
    expect(hit).not.toBeNull();
    expect(hit === banner || banner.contains(hit!)).toBe(true);
  }, 90_000);

  it("shows folder-picker errors in the wizard banner and focuses the stage when Advanced is closed", async () => {
    const mock = await openReviewStep();
    mock.handle("pick_workspace", () => {
      throw new Error("The folder picker could not open on this system.");
    });

    await clickButton("Add main workspace");
    await clickButton("Browse…");
    await waitFor(() => document.querySelector(".wizard-stage > .banner.error") !== null);

    const banner = document.querySelector<HTMLElement>(".wizard-stage > .banner.error")!;
    expect(banner.textContent).toContain("The folder picker could not open on this system.");
    expect(document.querySelector(".review-advanced-drawer")).toBeNull();
    expect(document.querySelectorAll(".banner.error").length).toBe(1);
    expect(document.activeElement).toBe(document.querySelector(".wizard-stage"));

    const rect = banner.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + 20, rect.top + 15);
    expect(hit).not.toBeNull();
    expect(hit === banner || banner.contains(hit!)).toBe(true);
  }, 90_000);

  it("blocks saving additional workspaces without a main workspace", async () => {
    const mock = await openReviewStep();
    let savedCount = 0;
    const defaultSave = mock.handlers.get("save_template")!;
    mock.handle("save_template", (args) => {
      savedCount += 1;
      return defaultSave(args);
    });

    const nameInput = document.querySelector<HTMLInputElement>('input[placeholder="Template name"]')!;
    await setInputValue(nameInput, "extra-only");

    // Add an additional workspace directly from the no-workspace state.
    await clickButton("Add additional workspace");
    expect(document.querySelector(".workspace-empty-card")).toBeNull();
    expect(findButton("Add main workspace")).toBeDefined();

    const pathInput = document.querySelector<HTMLInputElement>(
      'input[placeholder="Absolute folder path"]',
    )!;
    await setInputValue(pathInput, "/home/user/projects/shared-libs");
    const targetInput = document.querySelector<HTMLInputElement>(
      'input[placeholder*="Same as host path"]',
    )!;
    await setInputValue(targetInput, "/workspace/libs");

    // sbx rejects the shape, so Save and Save & launch stay disabled with an inline explanation instead of dropping the configured folder.
    expect(document.querySelector(".review-field-error")?.textContent).toMatch(
      /requires a main workspace/,
    );
    expect(findButton("Save template")!.disabled).toBe(true);
    expect(findButton("Save & launch")!.disabled).toBe(true);
    const form = document.querySelector<HTMLFormElement>(".review-step")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await settle();
    });
    expect(savedCount).toBe(0);

    // Adding a main workspace clears the block and keeps the extra folder.
    await clickButton("Add main workspace");
    const mainInput = document.querySelector<HTMLInputElement>(
      'input[placeholder="Absolute folder path"]',
    )!;
    await setInputValue(mainInput, "/home/user/projects/web");
    expect(document.querySelector(".review-field-error")).toBeNull();
    expect(findButton("Save template")!.disabled).toBe(false);

    await clickButton("Save template");
    await waitFor(() => document.body.innerText.includes("Template saved"));
    expect(savedCount).toBe(1);
  }, 90_000);

  it("blocks both save actions for a relative save location and re-enables them when fixed or cleared", async () => {
    const mock = await openReviewStep();
    let savedCount = 0;
    let capturedRequest: SaveTemplateRequestDto | null = null;
    const defaultSave = mock.handlers.get("save_template")!;
    mock.handle("save_template", (args) => {
      savedCount += 1;
      capturedRequest = args.request as SaveTemplateRequestDto;
      return defaultSave(args);
    });

    const nameInput = document.querySelector<HTMLInputElement>('input[placeholder="Template name"]')!;
    await setInputValue(nameInput, "save-path-check");

    await clickButton("Advanced");
    const savePathInput = document.querySelector<HTMLInputElement>(
      'input[placeholder="Sandy’s default location"]',
    )!;
    await setInputValue(savePathInput, "relative/path.yaml");
    await act(async () => {
      savePathInput.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
      await settle();
    });

    expect(savePathInput.getAttribute("aria-invalid")).toBe("true");
    expect(document.querySelector(".field-feedback")?.textContent).toMatch(
      /Enter an absolute template file path\./,
    );
    expect(findButton("Save template")!.disabled).toBe(true);
    expect(findButton("Save & launch")!.disabled).toBe(true);

    const form = document.querySelector<HTMLFormElement>(".review-step")!;
    await act(async () => {
      const submit = new Event("submit", { bubbles: true, cancelable: true });
      form.dispatchEvent(submit);
      await settle();
    });
    expect(savedCount).toBe(0);

    // Correcting the path to an absolute location enables both actions and still saves the custom path.
    await setInputValue(savePathInput, "/home/user/templates/save-path-check.yaml");
    expect(savePathInput.getAttribute("aria-invalid")).toBeNull();
    expect(findButton("Save template")!.disabled).toBe(false);
    expect(findButton("Save & launch")!.disabled).toBe(false);

    // A relative path blocks again; clearing to Sandy's storage re-enables saving immediately.
    await setInputValue(savePathInput, "relative/again.yaml");
    expect(findButton("Save template")!.disabled).toBe(true);
    expect(findButton("Save & launch")!.disabled).toBe(true);
    await clickButton("Use Sandy’s storage");
    expect(savePathInput.value).toBe("");
    expect(savePathInput.getAttribute("aria-invalid")).toBeNull();
    expect(findButton("Save template")!.disabled).toBe(false);
    expect(findButton("Save & launch")!.disabled).toBe(false);
    expect(document.querySelector(".review-advanced-dot")).toBeNull();

    await setInputValue(savePathInput, "/home/user/templates/save-path-check.yaml");
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await settle();
    });
    await clickButton("Save template");
    await waitFor(() => document.body.innerText.includes("Template saved"));
    expect(savedCount).toBe(1);
    expect(capturedRequest!.save_path).toBe("/home/user/templates/save-path-check.yaml");
  }, 90_000);

  it("takes over the rail with steps and dunes on desktop and uses the top bar in compact view", async () => {
    await openReviewStep();

    // Desktop viewport (1280x800): wizard steps and dunes take over the full rail.
    expect(document.querySelector(".rail .wizard-rail-steps")).not.toBeNull();
    expect(document.querySelector(".rail .wizard-rail-dunes .dunes")).not.toBeNull();
    expect(document.querySelector(".wizard-steps-bar")).toBeNull();
    expect(
      getComputedStyle(document.querySelector(".rail .railnav")!).display,
    ).toBe("none");
    expect(
      getComputedStyle(document.querySelector(".rail .navsettings")!).display,
    ).toBe("none");
    expect(
      document.querySelector('.rail .wizard-rail-steps button[aria-current="step"]')?.textContent,
    ).toContain("Review");

    // Compact viewport (600x480): steps move to the horizontal bar and the app rail returns.
    await act(async () => {
      await page.viewport(600, 480);
      await settle();
    });
    await waitFor(() => document.querySelector(".wizard-steps-bar") !== null);
    expect(document.querySelector(".rail .wizard-rail-steps")).toBeNull();
    expect(
      getComputedStyle(document.querySelector(".rail .navsettings")!).display,
    ).not.toBe("none");
    expect(
      document.querySelector('.wizard-steps-bar button[aria-current="step"]')?.textContent,
    ).toContain("Review");

    // Restoring desktop hands the rail back to the wizard.
    await act(async () => {
      await desktopViewport();
      await settle();
    });
    await waitFor(() => document.querySelector(".rail .wizard-rail-steps") !== null);
    expect(document.querySelector(".wizard-steps-bar")).toBeNull();
  }, 90_000);
});
