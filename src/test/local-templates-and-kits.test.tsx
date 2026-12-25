/**
 * Local kit providers and local environment template files:
 * - Settings lets users add a local kit folder (single kit or parent folder),
 *   validates absolute paths, and skips remote trust/version fetches.
 * - Create discovers local kits without requiring remote trust and shows a
 *   read-only Local badge on selected local mixins.
 * - Templates lets users add an existing local sbxenv.yaml file, hides Edit,
 *   keeps unchanged relative workspace paths untouched on launch, and removes
 *   only the library record without deleting the local file.
 */

import { afterEach, describe, expect, it } from "vite-plus/test";
import { act, useState } from "react";
import type { ProviderDto } from "../domain/ipc/catalog";
import type { SavedTemplateDto } from "../domain/ipc/templates";
import type { SavedTemplate } from "../domain/templates";
import CreatePage from "../features/create/components/CreatePage";
import Providers from "../features/settings/components/Providers";
import { LaunchPage } from "../features/templates/components/LaunchPage";
import TemplatesPage from "../features/templates/components/TemplatesPage";
import { localProviderKits, localTemplateFileFixture, localTemplateFixture } from "./fixtures";
import { installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

let mounted: Mounted | null = null;
afterEach(() => {
  mounted?.unmount();
  mounted = null;
});

const accessibleName = (candidate: Element) =>
  candidate.getAttribute("aria-label") ?? candidate.textContent ?? "";

const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
    accessibleName(candidate).includes(label),
  );

const click = async (element: HTMLElement | undefined, label: string) => {
  expect(element, `no control labelled ${label}`).toBeDefined();
  await act(async () => {
    element!.click();
    await settle(50);
  });
};

describe("local kit providers and local template files", () => {
  it("adds, browses, validates, and saves a local kit folder provider in Settings", async () => {
    const mock = installTauri();
    let savedProviders: ProviderDto[] = [];
    let versionCalls = 0;
    mock.handle("get_providers", () => []);
    mock.handle("trusted_sources", () => []);
    mock.handle("provider_versions", () => {
      versionCalls += 1;
      return [];
    });
    mock.handle("pick_kit_folder", () => "/home/user/local-kits");
    mock.handle("save_providers", (args) => {
      savedProviders = args.providers as ProviderDto[];
      return savedProviders;
    });

    mounted = mountApp(<Providers />, mock);
    await waitFor(() => button("Add local folder") !== undefined);

    await click(button("Add local folder"), "Add local folder");
    await waitFor(() => document.body.innerText.includes("Local folder"));
    // Local providers never prompt for GitHub trust or fetch GitHub tags.
    expect(document.body.innerText).not.toContain("Not trusted yet");
    expect(button("Refresh versions")).toBeUndefined();
    expect(versionCalls).toBe(0);

    await click(button("Browse…"), "Browse…");
    await waitFor(() => {
      const folderInput = document.querySelector<HTMLInputElement>(
        'input[placeholder="Absolute path to a kit or folder of kits"]',
      );
      return folderInput?.value === "/home/user/local-kits";
    });
    expect(document.querySelector(".provider-card-title")?.textContent).toBe("local-kits");

    await click(button("Save providers"), "Save providers");
    await waitFor(() => document.body.innerText.includes("Provider configuration saved to disk."));
    expect(savedProviders).toHaveLength(1);
    expect(savedProviders[0]).toMatchObject({
      kind: "local",
      label: "local-kits",
      repository: "/home/user/local-kits",
      reference: "",
      enabled: true,
    });
    expect(versionCalls).toBe(0);
  }, 60_000);

  it("marks invalid provider fields on save and shows the error in the sticky save action", async () => {
    const mock = installTauri();
    let saveCalls = 0;
    mock.handle("get_providers", () => []);
    mock.handle("trusted_sources", () => []);
    mock.handle("save_providers", () => {
      saveCalls += 1;
      return [];
    });

    mounted = mountApp(<Providers />, mock);
    await waitFor(() => button("Add GitHub repo") !== undefined);
    await click(button("Add GitHub repo"), "Add GitHub repo");
    await click(button("Add GitHub repo"), "Add GitHub repo");
    expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);

    await click(button("Save providers"), "Save providers");
    await waitFor(() => document.querySelectorAll(".field-feedback.invalid").length === 2);
    expect(saveCalls).toBe(0);

    const repositories = [
      ...document.querySelectorAll<HTMLInputElement>('input[id$="-repository"]'),
    ];
    expect(repositories).toHaveLength(2);
    for (const input of repositories) {
      expect(input.getAttribute("aria-invalid")).toBe("true");
      const field = input.closest(".field");
      expect(field?.classList.contains("is-invalid")).toBe(true);
      expect(field?.querySelector(".field-feedback.invalid")?.textContent).toContain(
        "Enter a repository or GitHub URL.",
      );
    }

    const banner = document.querySelector(".banner.error");
    expect(banner?.getAttribute("role")).toBe("alert");
    expect(banner?.textContent).toContain("Provider configuration needs attention.");
    expect(banner?.textContent).toContain("Give each provider a valid repository before saving.");
    expect(banner?.closest(".provider-save")).not.toBeNull();
  }, 60_000);

  it("edits a GitHub provider with the combined Version combobox and inline rename", async () => {
    const mock = installTauri();
    let savedProviders: ProviderDto[] = [];
    const refreshFlags: boolean[] = [];
    mock.handle("get_providers", () => [
      {
        id: "gh-1",
        label: "nikcio/docker-sandboxing",
        kind: "github",
        repository: "nikcio/docker-sandboxing",
        reference: "",
        enabled: true,
      },
    ]);
    mock.handle("trusted_sources", () => ["nikcio/docker-sandboxing"]);
    mock.handle("provider_versions", (args) => {
      refreshFlags.push(Boolean(args.refresh));
      return ["v4.0.0", "v3.9.0"];
    });
    mock.handle("save_providers", (args) => {
      savedProviders = args.providers as ProviderDto[];
      return savedProviders;
    });

    mounted = mountApp(<Providers />, mock);
    await waitFor(() => {
      const versionInput = document.querySelector<HTMLInputElement>(
        'input[role="combobox"][aria-label="Version"]',
      );
      return versionInput?.value === "v4.0.0";
    });

    // Opening the prefilled Version combobox shows all releases so the user can switch easily.
    const versionInput = document.querySelector<HTMLInputElement>(
      'input[role="combobox"][aria-label="Version"]',
    )!;
    await act(async () => {
      versionInput.focus();
      versionInput.click();
      await settle(50);
    });
    const options = [...document.querySelectorAll<HTMLLIElement>('[role="option"]')].map(
      (option) => option.textContent,
    );
    expect(options).toEqual(["v4.0.0", "v3.9.0"]);

    await click(button("Refresh versions"), "Refresh versions");
    await waitFor(() => refreshFlags.includes(true));

    await click(button("Rename nikcio/docker-sandboxing"), "Rename");
    const renameInput = document.querySelector<HTMLInputElement>(
      'input[aria-label="Display name"]',
    );
    expect(renameInput).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        renameInput,
        "Official Sandboxing",
      );
      renameInput!.dispatchEvent(new Event("input", { bubbles: true }));
      renameInput!.blur();
      await settle(50);
    });
    expect(document.querySelector(".provider-card-title")?.textContent).toBe("Official Sandboxing");

    await click(button("Save providers"), "Save providers");
    await waitFor(() => document.body.innerText.includes("Provider configuration saved to disk."));
    expect(savedProviders[0]).toMatchObject({
      label: "Official Sandboxing",
      repository: "nikcio/docker-sandboxing",
      reference: "v4.0.0",
    });
  }, 60_000);

  it("discovers and selects a local mixin in Create without remote trust or version switching", async () => {
    const mock = installTauri();
    const localProvider: ProviderDto = {
      id: "local-dev",
      label: "Team Local Kits",
      kind: "local",
      repository: "/home/user/local-kits",
      reference: "",
      enabled: true,
    };
    let versionCalls = 0;
    mock.handle("get_providers", () => [localProvider]);
    mock.handle("trusted_sources", () => []);
    mock.handle("provider_versions", () => {
      versionCalls += 1;
      return [];
    });
    mock.handle("discover_kits", () => ({
      kits: [
        ...localProviderKits(localProvider),
        {
          id: "builtin:shell",
          name: "shell",
          display_name: null,
          description: "Built-in shell agent (v3)",
          source: "shell",
          schema_version: 3,
          kind: "workload",
          provider_id: "builtin",
          required_agent: null,
          reference: null,
          arguments: [],
        },
      ],
      warnings: [],
    }));

    mounted = mountApp(<CreatePage onClose={() => {}} />, mock);
    await waitFor(() => document.querySelector(".provider-list") !== null);
    expect(document.body.innerText).toContain("Team Local Kits");
    expect(document.body.innerText).toContain("/home/user/local-kits");
    expect(document.body.innerText).toContain("Local");
    expect(document.body.innerText).toContain("Rescan folder");
    expect(button("Trust provider")).toBeUndefined();

    await click(button("Next"), "Next");
    await waitFor(() => document.body.innerText.includes("Choose an agent or workload"));
    const shellOption = [...document.querySelectorAll<HTMLLabelElement>("label.option")].find(
      (candidate) => candidate.textContent?.includes("shell"),
    );
    await click(shellOption, "shell option");
    await click(button("Choose tools"), "Choose tools");
    await waitFor(() => document.body.innerText.includes("Local Dev Tool"));

    const toolOption = [...document.querySelectorAll<HTMLLabelElement>("label.tool-option")].find(
      (candidate) => candidate.textContent?.includes("Local Dev Tool"),
    );
    await click(toolOption, "Local Dev Tool option");
    await waitFor(() => document.querySelector(".mixin-card") !== null);
    const card = document.querySelector(".mixin-card")!;
    expect(card.textContent).toContain("Local Dev Tool");
    expect(card.textContent).toContain("Local");
    expect(card.querySelector("select")).toBeNull();
    expect(versionCalls).toBe(0);
  }, 60_000);

  it("adds, inspects, launches without editing relative paths, and removes a local template file", async () => {
    const mock = installTauri();
    let templates: SavedTemplateDto[] = [];
    const launches: Record<string, unknown>[] = [];
    const deleted: string[] = [];

    mock.handle("list_templates", () => [...templates]);
    mock.handle("template_warnings", () => []);
    mock.handle("sandboxes", () => []);
    mock.handle("pick_local_template_file", () => localTemplateFileFixture);
    mock.handle("add_local_template", (args) => {
      const added: SavedTemplateDto = {
        ...localTemplateFixture,
        path: String(args.path),
      };
      templates = [added];
      return added;
    });
    mock.handle("launch_template", (args) => {
      launches.push(args);
      return { resumed: false, summary: "" };
    });
    mock.handle("delete_template", (args) => {
      deleted.push(String(args.id));
      templates = templates.filter((item) => item.id !== args.id);
    });

    function TemplatesWithLaunch() {
      const [launching, setLaunching] = useState<SavedTemplate | null>(null);
      return (
        <>
          <div hidden={launching !== null}>
            <TemplatesPage
              active={launching === null}
              onCreate={() => {}}
              onEdit={() => {}}
              onLaunch={setLaunching}
            />
          </div>
          {launching && (
            <LaunchPage
              template={launching}
              onLaunched={() => {}}
              onClose={() => setLaunching(null)}
            />
          )}
        </>
      );
    }

    mounted = mountApp(<TemplatesWithLaunch />, mock);
    await waitFor(() => button("Add local file") !== undefined);

    await click(button("Add local file"), "Add local file");
    await waitFor(() => document.body.innerText.includes("local-app"));
    expect(document.body.innerText).toContain("Local file");
    expect(document.body.innerText).toContain("./app");

    // Inspect the local template: Edit is hidden and Delete is Remove.
    await click(
      document.querySelector<HTMLButtonElement>('[data-template-row="tpl-local-1"]') ?? undefined,
      "local-app row",
    );
    await waitFor(() => document.body.innerText.includes(localTemplateFileFixture));
    expect(button("Edit")).toBeUndefined();
    expect(button("Remove")).toBeDefined();

    // Launch with the relative workspace unchanged: workspace override is omitted so the backend invokes sbx directly on the original environment file.
    await click(button("Launch"), "Launch");
    await waitFor(() => document.querySelector(".launch-page") !== null);
    const wsInput = document.querySelector<HTMLInputElement>(
      'input[placeholder="Project path (absolute or relative to the file)"]',
    );
    expect(wsInput?.value).toBe("./app");
    await click(button("Launch sandbox"), "Launch sandbox");
    await waitFor(() => document.body.innerText.includes("Sandbox launched"));
    expect(launches).toHaveLength(1);
    expect("workspace" in launches[0]).toBe(false);

    await click(button("Close"), "Close");
    await waitFor(() => document.querySelector(".launch-page") === null);

    // Removing explains that the local file stays untouched on disk.
    await click(button("Remove"), "Remove");
    await waitFor(() => document.body.innerText.includes("Remove local-app?"));
    expect(document.body.innerText).toContain("stays untouched on disk");
    await click(button("Remove from library"), "Remove from library");
    await waitFor(() => deleted.length === 1);
    await waitFor(() => document.body.innerText.includes("A starting point worth keeping"));
    await waitFor(
      () =>
        document.activeElement ===
        document.querySelector('input[aria-label="Search templates"]'),
    );
  }, 60_000);
});
