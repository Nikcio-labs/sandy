/**
 * Provider and CLI strings are untrusted display data. Unicode bidi controls
 * must not reorder them into an innocent-looking name, and two providers'
 * otherwise identical kits must stay visually distinguishable.
 */

import { afterAll, describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { act } from "react";
import type { KitOptionDto, ProviderDto } from "../domain/ipc/catalog";
import CreatePage from "../features/create/components/CreatePage";
import { FinishedPanel } from "../features/create/components/FinishedPanel";
import { SandboxesPage } from "../features/dashboard";
import { TemplateInspector } from "../features/templates/components/TemplateInspector";
import Advanced from "../features/settings/components/Advanced";
import { Updates } from "../features/updates";
import { LaunchConsole } from "../common/components/LaunchConsole";
import { installTauri, mountApp, type Mounted } from "./mount";
import { settle, waitFor } from "./wait";

const RLO = "\u202E";

const provider = (id: string, label: string): ProviderDto => ({
  id,
  label,
  kind: "github",
  repository: `team/${id}`,
  reference: "",
  enabled: true,
});

const agent = (
  providerId: string,
  name: string,
  id = `${providerId}:${name}`,
  source = `git+https://github.com/team/${providerId}.git#ref=abc&dir=kits/claude-code`,
): KitOptionDto => ({
  id,
  name,
  description: "Anthropic's Claude Code agent with the Docker sandbox toolchain.",
  source,
  schema_version: 2,
  kind: "agent",
  provider_id: providerId,
  required_agent: null,
  reference: "v1.2.0",
  arguments: [],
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

const openAgentStep = async (providers: ProviderDto[], kits: KitOptionDto[]) => {
  const mock = installTauri();
  mock.handle("get_providers", () => providers);
  mock.handle("discover_kits", () => ({ kits, warnings: [] }));
  mounted.push(mountApp(<CreatePage onClose={() => {}} />, mock));
  await waitFor(() => document.querySelector(".provider-list") !== null);
  await click(button("Next"), "Next");
  await waitFor(() => document.querySelector('.option input[type="radio"]') !== null);
};

const titles = () =>
  [...document.querySelectorAll(".options .option-title strong")].map(
    (element) => element.textContent,
  );

const mounted: Mounted[] = [];
afterAll(() => {
  for (const instance of mounted) instance.unmount();
});

describe("untrusted display strings", () => {
  it("shows a bidi kit name as a visible escape instead of reversing it", async () => {
    await openAgentStep(
      [provider("official", "Official kits")],
      [
        agent("official", "Claude Code", "official:claude"),
        agent("official", `${RLO}edoC edualC`, "official:bidi"),
      ],
    );

    expect(titles()).toEqual(["Claude Code", "[U+202E]edoC edualC"]);
    expect(document.body.textContent).not.toContain(RLO);
    // The raw id still drives selection and keys.
    expect(document.querySelector('input[value="official:bidi"]')).not.toBeNull();
  }, 90_000);

  it("attributes each kit to its provider so identical cards stay distinct", async () => {
    await openAgentStep(
      [provider("official", "Official kits"), provider("third-party", "Third-party kits")],
      [
        agent("official", "Claude Code", "official:claude"),
        agent("third-party", "Claude Code", "third-party:claude"),
      ],
    );

    const cards = [...document.querySelectorAll(".options .option")].map((card) =>
      card.textContent?.replace(/\s+/g, " ").trim(),
    );
    expect(cards).toHaveLength(2);
    expect(new Set(cards).size).toBe(2);
    expect(document.body.textContent).toContain("Official kits");
    expect(document.body.textContent).toContain("Third-party kits");
  }, 90_000);

  it("shows bidi sandbox names as visible escapes in the dashboard list", async () => {
    const mock = installTauri();
    mock.handle("sandboxes", () => [
      { name: "web", state: "running", agent: "claude-code", workspace: "~/projects/web" },
      { name: `${RLO}bew`, state: "running", agent: "claude-code", workspace: "~/projects/web" },
    ]);
    mounted.push(
      mountApp(
        <SandboxesPage
          status={{ sbxInstalled: true, signedIn: true, imagePasteOn: true, sshSetUp: true }}
          onCreate={() => {}}
          onCount={() => {}}
        />,
        mock,
      ),
    );

    await waitFor(() => document.querySelector(".rows .rowname") !== null);
    const names = [...document.querySelectorAll(".rows .rowname")].map(
      (element) => element.textContent,
    );
    expect(names).toEqual(["web", "[U+202E]bew"]);
    expect(document.body.textContent).not.toContain(RLO);
  }, 90_000);

  it("escapes bidi controls in every rendered YAML view but keeps raw copy text", async () => {
    // Review step: the generated preview and the exact kit source.
    await openAgentStep(
      [provider("official", "Official kits")],
      [agent("official", `${RLO}edoC edualC`, "official:bidi", `git+https://x/#dir=${RLO}bew`)],
    );
    await click(
      document.querySelector<HTMLInputElement>('input[value="official:bidi"]') ?? undefined,
      "bidi agent",
    );
    await click(button("Choose mixins"), "Choose mixins");
    await waitFor(() => button("Project details") !== undefined);
    await click(button("Project details"), "Project details");
    await waitFor(() => document.querySelector(".catalog-yaml") !== null);
    const preview = document.querySelector(".catalog-yaml")?.textContent ?? "";
    expect(preview).toContain("[U+202E]edoC edualC");
    expect(preview).toContain("[U+202E]bew");
    expect(preview).not.toContain(RLO);
    const source = document.querySelector(".catalog-reference-list code")?.textContent ?? "";
    expect(source).toContain("[U+202E]bew");
    expect(source).not.toContain(RLO);

    const saved = {
      id: "tpl-bidi",
      name: `${RLO}bew`,
      path: `/home/user/${RLO}templates.yaml`,
      agent: `${RLO}agent`,
      workspace: "",
      kitVersion: 2 as const,
      content: 'schemaVersion: "1"\nname: "\u202Ebew"\nagent: "\u202Eagent"\n',
    };

    // Finished create panel.
    mounted.push(
      mountApp(
        <FinishedPanel
          saved={saved}
          launched={false}
          launchPhase={null}
          launchOutput=""
          busy={false}
          error={null}
          copyNotice=""
          onRetryLaunch={() => {}}
          onCopy={() => {}}
          onClose={() => {}}
        />,
        installTauri(),
      ),
    );
    await waitFor(() => document.querySelector(".catalog-yaml") !== null);
    const finishedYaml = document.querySelector(".catalog-yaml")?.textContent ?? "";
    expect(finishedYaml).toContain("[U+202E]bew");
    expect(finishedYaml).not.toContain(RLO);

    // Template detail pane.
    mounted.push(
      mountApp(
        <TemplateInspector
          template={saved}
          onBack={() => {}}
          onDelete={() => {}}
          onLaunch={() => {}}
          onCopyYaml={() => {}}
        />,
        installTauri(),
      ),
    );
    await waitFor(() => document.querySelector(".templatepane-yaml") !== null);
    const savedYaml = document.querySelector(".templatepane-yaml")?.textContent ?? "";
    expect(savedYaml).toContain("[U+202E]bew");
    expect(savedYaml).not.toContain(RLO);
  }, 90_000);

  it("neutralizes bidi controls in launch output without mangling emoji", async () => {
    const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}";
    const mock = installTauri();
    mounted.push(
      mountApp(
        <LaunchConsole lines={[`pulling image for ${RLO}bew`, `built by ${family}`, "done"]} />,
        mock,
      ),
    );

    await waitFor(() => document.querySelector(".console") !== null);
    const console = document.querySelector<HTMLPreElement>(".console");
    expect(console?.textContent).toContain("[U+202E]bew");
    expect(console?.textContent).toContain(family);
    expect(console?.textContent).not.toContain("[U+200D]");
    expect(console?.textContent).toContain("done");
    expect(console?.textContent).not.toContain(RLO);
  }, 90_000);

  it("escapes bidi controls in the debug log summary and detail", async () => {
    const mock = installTauri();
    mock.handle("read_debug_log", () =>
      JSON.stringify({
        timestamp: "2026-10-28T09:12:40.120Z",
        kind: "cli",
        summary: `Started ${RLO}bew`,
        detail: `workspace ${RLO}projects`,
        outcome: "ok",
      }),
    );
    mounted.push(mountApp(<Advanced />, mock));

    await waitFor(() => document.querySelector(".debug-log-entry") !== null);
    const entry = document.querySelector(".debug-log-entry")?.textContent ?? "";
    expect(entry).toContain("[U+202E]bew");
    expect(entry).toContain("[U+202E]projects");
    expect(entry).not.toContain(RLO);
  }, 90_000);

  it("escapes bidi controls in the update version and changelog", async () => {
    const mock = installTauri();
    mock.handle("plugin:updater|check", () => ({
      rid: 1,
      currentVersion: "0.1.0",
      version: `${RLO}9.9.9`,
      body: `## Fixed &#x202E;bew &rlm;and &#8238;code\n\nRelease notes.`,
    }));
    mounted.push(mountApp(<Updates />, mock));

    await waitFor(
      () =>
        document.body.innerText.includes("Check for updates") ||
        document.body.innerText.includes("Download update"),
    );
    if (!document.body.innerText.includes("Download update")) {
      await click(button("Check for updates"), "Check for updates");
    }
    await waitFor(() => document.body.innerText.includes("is available"));
    expect(document.body.innerText).toContain("[U+202E]9.9.9");
    expect(document.body.innerText).not.toContain(RLO);

    await click(button("See changes"), "See changes");
    await waitFor(() => document.querySelector(".changelog-body") !== null);
    const changelog = document.querySelector(".changelog-body")?.textContent ?? "";
    expect(changelog).toContain("[U+202E]bew");
    expect(changelog).toContain("[U+200F]and");
    expect(changelog).toContain("[U+202E]code");
    expect(changelog).not.toContain(RLO);
    expect(changelog).not.toContain("\u200F");
    expect(
      document.querySelector(".appdialog h2")?.textContent ?? "",
    ).toContain("[U+202E]9.9.9");
  }, 90_000);

  it("keeps a long provider badge inside a narrow agent card", async () => {
    const label = `Provider ${"x".repeat(64)}`;
    await page.viewport(414, 896);
    try {
      await openAgentStep([provider("long", label)], [agent("long", "Claude Code")]);
      await waitFor(() => document.querySelector(".provider-attribution") !== null);
      await settle(50);

      const badge = document.querySelector<HTMLElement>(".provider-attribution");
      const card = badge?.closest<HTMLElement>(".option");
      expect(badge).not.toBeNull();
      expect(card).not.toBeNull();
      expect(badge!.scrollWidth).toBeLessThanOrEqual(badge!.clientWidth + 1);
      expect(card!.scrollWidth).toBeLessThanOrEqual(card!.clientWidth + 1);
      expect(badge!.getBoundingClientRect().right).toBeLessThanOrEqual(
        card!.getBoundingClientRect().right + 1,
      );
    } finally {
      await page.viewport(1280, 800);
    }
  }, 90_000);
});
