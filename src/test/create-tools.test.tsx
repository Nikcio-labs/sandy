/**
 * The Tools step combines browsing and per-mixin configuration in one view:
 * each selected tool starts minimized unless it has required settings,
 * minimizes when another tool is selected (even one without settings),
 * switches versions in place via an inline dropdown, reorders by dragging
 * the row, removes via a trashcan button, and summarizes settings on one line.
 */

import { afterAll, describe, expect, it } from "vite-plus/test";
import { act } from "react";
import type { KitOptionDto } from "../domain/ipc/catalog";
import CreatePage from "../features/create/components/CreatePage";
import { latestProviderReference, previousProviderReference, providerCatalog } from "./fixtures";
import { installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    accessibleName(candidate).includes(label),
  );

const click = async (element: HTMLElement | null | undefined, label: string) => {
  expect(element, `missing element: ${label}`).toBeTruthy();
  await act(async () => {
    element!.click();
    await settle(50);
  });
};

const setInput = async (control: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(control, value);
    control.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(20);
  });
};

const catalogOption = (name: string) =>
  [...document.querySelectorAll<HTMLElement>("label.tool-option")].find(
    (candidate) => candidate.querySelector("strong")?.textContent === name,
  );

const mixinCard = (name: string) =>
  [...document.querySelectorAll<HTMLElement>("li.mixin-card")].find(
    (candidate) => candidate.querySelector(".mixin-card-title-row strong")?.textContent === name,
  );

const orderedCardNames = () =>
  [...document.querySelectorAll("li.mixin-card .mixin-card-title-row strong")].map(
    (element) => element.textContent,
  );

// Labels the captured provider descriptors declare through displayName.
const NODE_LABEL = "Node.js / PNPM";
const RUST_LABEL = "Rust / cargo";
const DOCKER_HUB_LABEL = "Docker Hub";

const mounted: Mounted[] = [];
afterAll(() => {
  for (const instance of mounted) instance.unmount();
});

async function openToolsStep(mock = installTauri()) {
  mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));
  await waitFor(() => document.querySelector(".provider-list") !== null);
  await waitFor(() => button("Next") !== undefined && !button("Next")!.disabled);
  await click(button("Next"), "Next");
  await waitFor(() => document.querySelector("label.option") !== null);
  const shell = [...document.querySelectorAll<HTMLElement>("label.option")].find((candidate) =>
    candidate.querySelector(".option-title")?.textContent?.includes("shell"),
  );
  await click(shell, "shell");
  await click(button("Choose tools"), "Choose tools");
  await waitFor(() => document.querySelector(".tools-workbench") !== null);
}

describe("unified tools step", () => {
  it("minimizes tools by default unless required, collapses open tools when any extra tool is selected, and truncates summaries to one line", async () => {
    await openToolsStep();

    expect(document.querySelector(".tools-catalog-pane")).not.toBeNull();
    expect(document.querySelector(".tools-selected-pane")).not.toBeNull();
    expect(document.querySelector(".tools-workbench")?.classList.contains("details-wide")).toBe(
      false,
    );
    expect(document.querySelector(".tools-selected-pane")?.classList.contains("is-compact")).toBe(
      true,
    );
    expect(button("Configure tools")).toBeUndefined();
    expect(button("Browse tools")).toBeUndefined();

    // Selecting a tool with only optional settings starts minimized with a one-line summary
    // and keeps the selected tools details pane compact.
    await click(catalogOption(NODE_LABEL), "node tool");
    await waitFor(() => mixinCard(NODE_LABEL) !== undefined);
    const nodeCard = mixinCard(NODE_LABEL)!;
    expect(nodeCard.classList.contains("expanded")).toBe(false);
    expect(document.querySelector(".tools-workbench")?.classList.contains("details-wide")).toBe(
      false,
    );
    const summary = nodeCard.querySelector<HTMLElement>(".mixin-card-summary")!;
    expect(summary.textContent).toContain("nodeVersion: lts");
    expect(summary.textContent).toContain("pnpmVersion: latest");
    const summaryStyle = getComputedStyle(summary);
    expect(summaryStyle.whiteSpace).toBe("nowrap");
    expect(summaryStyle.textOverflow).toBe("ellipsis");
    expect(summaryStyle.overflow).toBe("hidden");

    // Expand node to inspect its contained settings; the details pane widens.
    await click(nodeCard.querySelector<HTMLButtonElement>(".mixin-card-toggle"), "Expand node");
    await waitFor(() => mixinCard(NODE_LABEL)?.classList.contains("expanded") === true);
    expect(mixinCard(NODE_LABEL)!.textContent).toContain("nodeVersion");
    expect(document.querySelector(".tools-workbench")?.classList.contains("details-wide")).toBe(
      true,
    );

    // Selecting a tool with NO settings minimizes the open node card and returns the details pane to compact.
    await click(catalogOption(DOCKER_HUB_LABEL), "docker-hub tool");
    await waitFor(() => mixinCard(DOCKER_HUB_LABEL) !== undefined);
    expect(mixinCard(NODE_LABEL)?.classList.contains("expanded")).toBe(false);
    expect(mixinCard(DOCKER_HUB_LABEL)?.classList.contains("expanded")).toBe(false);
    expect(mixinCard(DOCKER_HUB_LABEL)?.querySelector(".mixin-card-toggle")).toBeNull();
    expect(document.querySelector(".tools-workbench")?.classList.contains("details-wide")).toBe(
      false,
    );

    // Trashcan remove button removes the tool cleanly.
    const removeButton = mixinCard(DOCKER_HUB_LABEL)!.querySelector<HTMLButtonElement>(
      `button[aria-label="Remove ${DOCKER_HUB_LABEL}"]`,
    );
    expect(removeButton?.querySelector("svg")).not.toBeNull();
    await click(removeButton, `Remove ${DOCKER_HUB_LABEL}`);
    await waitFor(() => mixinCard(DOCKER_HUB_LABEL) === undefined);
  }, 90_000);

  it("shows the provider display name while the kit name stays searchable", async () => {
    await openToolsStep();

    const node = catalogOption(NODE_LABEL);
    expect(node?.querySelector("strong")?.textContent).toBe(NODE_LABEL);
    await click(node, "node tool");
    await waitFor(() => mixinCard(NODE_LABEL) !== undefined);
    expect(mixinCard(NODE_LABEL)?.querySelector("strong")?.textContent).toBe(NODE_LABEL);

    const search = document.querySelector<HTMLInputElement>('input[placeholder="Search tools…"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(search, "node");
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await settle(50);
    });
    await waitFor(
      () => catalogOption(NODE_LABEL) !== undefined && catalogOption(RUST_LABEL) === undefined,
    );
  }, 90_000);

  it("reorders tools by dragging a row and via keyboard arrows on the handle", async () => {
    await openToolsStep();
    await click(catalogOption(NODE_LABEL), "node tool");
    await click(catalogOption(RUST_LABEL), "rust tool");
    await waitFor(() => orderedCardNames().length === 2);
    expect(orderedCardNames()).toEqual([NODE_LABEL, RUST_LABEL]);

    const nodeHead = mixinCard(NODE_LABEL)!.querySelector<HTMLElement>(".mixin-card-head")!;
    const rustHead = mixinCard(RUST_LABEL)!.querySelector<HTMLElement>(".mixin-card-head")!;
    const nodeRect = nodeHead.getBoundingClientRect();
    const rustRect = rustHead.getBoundingClientRect();

    // Drag rust row onto node row using pointer events.
    await act(async () => {
      rustHead.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          clientX: rustRect.left + 20,
          clientY: rustRect.top + rustRect.height / 2,
        }),
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          clientX: nodeRect.left + 20,
          clientY: nodeRect.top + nodeRect.height / 2,
        }),
      );
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          clientX: nodeRect.left + 20,
          clientY: nodeRect.top + nodeRect.height / 2,
        }),
      );
      await settle(50);
    });
    expect(orderedCardNames()).toEqual([RUST_LABEL, NODE_LABEL]);

    // Keyboard arrow down on rust's reorder handle moves it back below node.
    const handle = mixinCard(RUST_LABEL)!.querySelector<HTMLButtonElement>(".mixin-drag-handle")!;
    await act(async () => {
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      await settle(50);
    });
    expect(orderedCardNames()).toEqual([NODE_LABEL, RUST_LABEL]);
  }, 90_000);

  it("changes a tool version in place from the inline version dropdown and keeps an expanded card open", async () => {
    await openToolsStep();
    await click(catalogOption(NODE_LABEL), "node tool");
    await waitFor(() => mixinCard(NODE_LABEL) !== undefined);

    const card = mixinCard(NODE_LABEL)!;
    expect(card.textContent).not.toContain("Change version");
    expect(card.textContent).not.toContain("Apply version");

    // Expand the card first so we verify version switching preserves expansion.
    await click(card.querySelector<HTMLButtonElement>(".mixin-card-toggle"), "Expand node");
    await waitFor(() => mixinCard(NODE_LABEL)?.classList.contains("expanded") === true);

    const versionSelect = mixinCard(NODE_LABEL)!.querySelector<HTMLSelectElement>(
      `select[aria-label="${NODE_LABEL} version"]`,
    )!;
    await waitFor(() =>
      [...versionSelect.options].some((option) => option.value === previousProviderReference),
    );
    expect(versionSelect.value).toBe(latestProviderReference);

    await act(async () => {
      versionSelect.value = previousProviderReference;
      versionSelect.dispatchEvent(new Event("change", { bubbles: true }));
      await settle(50);
    });

    await waitFor(
      () =>
        mixinCard(NODE_LABEL)?.querySelector<HTMLSelectElement>(`select[aria-label="${NODE_LABEL} version"]`)
          ?.value === previousProviderReference,
    );
    expect(mixinCard(NODE_LABEL)?.classList.contains("expanded")).toBe(true);
    expect(mixinCard(NODE_LABEL)?.textContent).toContain(`Update to ${latestProviderReference}`);
  }, 90_000);

  it("auto-expands tools with required settings and reveals missing required inputs on submit", async () => {
    const mock = installTauri();
    const base = providerCatalog(latestProviderReference);
    const requiredMixin: KitOptionDto = {
      id: "nikcio-docker-sandboxing:required-tool",
      name: "private-registry",
      description: "Configures access to an internal registry.",
      source:
        "git+https://github.com/nikcio/docker-sandboxing.git#ref=abc1234&dir=mixins-v3/private-registry",
      schema_version: 3,
      kind: "mixin",
      provider_id: "nikcio-docker-sandboxing",
      required_agent: null,
      reference: latestProviderReference,
      arguments: [
        {
          name: "REGISTRY_HOST",
          description: "Hostname of the internal container registry.",
          required: true,
          default: null,
          choices: [],
        },
      ],
    };
    mock.handle("discover_kits", () => ({
      ...base,
      kits: [requiredMixin, ...base.kits],
    }));

    await openToolsStep(mock);
    await click(catalogOption("private-registry"), "private-registry");
    await waitFor(
      () =>
        mixinCard("private-registry")?.classList.contains("expanded") === true &&
        mixinCard("private-registry")?.classList.contains("invalid") === true,
    );

    expect(button("Complete required inputs")).toBeDefined();
    // Collapsing the card still marks it invalid, and submitting re-opens it.
    await click(
      mixinCard("private-registry")?.querySelector<HTMLButtonElement>(".mixin-card-toggle"),
      "Collapse private-registry",
    );
    expect(mixinCard("private-registry")?.classList.contains("expanded")).toBe(false);

    await click(button("Complete required inputs"), "Complete required inputs");
    await waitFor(() => mixinCard("private-registry")?.classList.contains("expanded") === true);
    expect(
      mixinCard("private-registry")?.querySelector<HTMLInputElement>('input[aria-invalid="true"]'),
    ).not.toBeNull();
  }, 90_000);

  it("flags a value that misses the kit pattern and blocks review until it matches", async () => {
    await openToolsStep();
    await click(catalogOption(NODE_LABEL), "node tool");
    await waitFor(() => mixinCard(NODE_LABEL) !== undefined);
    await click(
      mixinCard(NODE_LABEL)!.querySelector<HTMLButtonElement>(".mixin-card-toggle"),
      "Expand node",
    );
    await waitFor(() => mixinCard(NODE_LABEL)?.classList.contains("expanded") === true);

    const card = mixinCard(NODE_LABEL)!;
    expect(card.textContent).toContain("Pattern:");
    const version = card.querySelector<HTMLInputElement>(".kit-input-field input")!;
    await setInput(version, "banana");

    await waitFor(() => mixinCard(NODE_LABEL)!.classList.contains("invalid"));
    expect(version.getAttribute("aria-invalid")).toBe("true");
    expect(mixinCard(NODE_LABEL)!.textContent).toContain(
      "Use a value that matches this setting’s pattern.",
    );
    expect(mixinCard(NODE_LABEL)!.textContent).toContain("Invalid input");
    expect(button("Review template")).toBeUndefined();
    expect(button("Fix invalid inputs")).toBeDefined();

    await setInput(version, "lts");
    await waitFor(() => button("Review template") !== undefined);
    expect(version.getAttribute("aria-invalid")).toBeNull();
  }, 90_000);
});
